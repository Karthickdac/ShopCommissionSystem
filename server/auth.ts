import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import { Express } from "express";
import session from "express-session";
import { scrypt, randomBytes, timingSafeEqual } from "crypto";
import { promisify } from "util";
import { storage } from "./storage";
import { User as SelectUser } from "@shared/schema";

declare global {
  namespace Express {
    interface User extends SelectUser {}
  }
}

const scryptAsync = promisify(scrypt);

async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const buf = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${buf.toString("hex")}.${salt}`;
}

async function comparePasswords(supplied: string, stored: string) {
  // Handle plain text passwords for testing (temporary)
  if (!stored.includes('.')) {
    return supplied === stored;
  }
  
  const [hashed, salt] = stored.split(".");
  if (!salt) {
    return supplied === stored; // fallback for plain text
  }
  
  const hashedBuf = Buffer.from(hashed, "hex");
  const suppliedBuf = (await scryptAsync(supplied, salt, 64)) as Buffer;
  return timingSafeEqual(hashedBuf, suppliedBuf);
}

export function setupAuth(app: Express) {
  app.set("trust proxy", 1);

  const sessionSettings: session.SessionOptions = {
    secret: process.env.SESSION_SECRET || "fish-trading-pos-v-stable",
    resave: true,
    saveUninitialized: true,
    store: storage.sessionStore,
    name: 'sid',
    proxy: true,
    rolling: true,
    cookie: {
      maxAge: 30 * 24 * 60 * 60 * 1000,
      secure: false, 
      httpOnly: true,
      sameSite: 'lax',
      path: '/'
    }
  };

  app.use(session(sessionSettings));
  app.use(passport.initialize());
  app.use(passport.session());

  // Add a debug middleware to log session on every request
  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) {
      const sessUser = (req.session as any)?.passport?.user;
      console.log(`[AUTH DEBUG] ${req.method} ${req.path} - SessionID: ${req.sessionID}, Auth: ${req.isAuthenticated()}, User: ${req.user ? (req.user as any).username : 'none'}`);
      
      // Force session save for every API call to ensure persistence
      if (req.session && req.isAuthenticated()) {
        req.session.save();
      }
    }
    next();
  });

  passport.use(
    new LocalStrategy(async (username, password, done) => {
      try {
        console.log(`Login attempt: ${username}`);
        const user = await storage.getUserByUsername(username);
        
        if (!user) {
          console.log(`User not found: ${username}`);
          return done(null, false);
        }
        
        const passwordMatch = await comparePasswords(password, user.password);
        console.log(`Password match for ${username}: ${passwordMatch}`);
        
        if (!passwordMatch) {
          return done(null, false);
        }
        
        // Update last login time
        await storage.updateUserLastLogin(user.id);
        return done(null, user);
      } catch (error) {
        console.error('Login error:', error);
        return done(error);
      }
    }),
  );

  passport.serializeUser((user: any, done) => {
    console.log(`[AUTH DEBUG] Serializing user: ${user.id}`);
    done(null, user.id);
  });

  passport.deserializeUser(async (id: number, done) => {
    try {
      console.log(`[AUTH DEBUG] Deserializing user ID: ${id}`);
      const user = await storage.getUser(id);
      if (!user) {
        console.log(`[AUTH DEBUG] User not found during deserialization: ${id}`);
        return done(null, false);
      }
      done(null, user);
    } catch (error) {
      console.error('[AUTH DEBUG] Deserialization error:', error);
      done(error);
    }
  });

  app.post("/api/register", async (req, res, next) => {
    const existingUser = await storage.getUserByUsername(req.body.username);
    if (existingUser) {
      return res.status(400).send("Username already exists");
    }

    const user = await storage.createUser({
      ...req.body,
      password: await hashPassword(req.body.password),
    });

    req.login(user, (err) => {
      if (err) return next(err);
      res.status(201).json(user);
    });
  });

  app.post("/api/login", (req, res, next) => {
    const { shopId } = req.body;
    
    passport.authenticate("local", (err: any, user: any, info: any) => {
      if (err) return next(err);
      if (!user) return res.status(401).json({ error: "Invalid credentials" });
      
    req.login(user, (err) => {
        if (err) {
          console.error('Passport login error:', err);
          return next(err);
        }
        
        // Set session data AFTER passport login
        if (shopId) {
          (req.session as any).selectedShopId = parseInt(shopId);
        } else if (user.role === 'super_admin' || user.role === 'superadmin') {
          (req.session as any).selectedShopId = null;
        } else if (user.shopId !== undefined && user.shopId !== null) {
          (req.session as any).selectedShopId = user.shopId;
        }

        // Return user object. Passport handles session serialization.
        // Explicitly save session to ensure cookie is sent
        req.session.save((err) => {
          if (err) {
            console.error('Session save error:', err);
            return next(err);
          }
          console.log(`[AUTH DEBUG] Login SUCCESS for ${user.username}. SessionID: ${req.sessionID}, PassportUser: ${(req.session as any).passport?.user}`);
          res.status(200).json({ ...user, selectedShopId: (req.session as any).selectedShopId });
        });
      });
    })(req, res, next);
  });

  app.post("/api/logout", (req, res, next) => {
    req.logout((err) => {
      if (err) return next(err);
      res.sendStatus(200);
    });
  });

  app.get("/api/user", (req, res) => {
    if (!req.isAuthenticated()) return res.sendStatus(401);
    res.json({ ...req.user, selectedShopId: (req.session as any).selectedShopId });
  });

  // Endpoint for super admin to select a shop
  app.post("/api/select-shop", (req, res) => {
    if (!req.isAuthenticated()) return res.sendStatus(401);
    if (req.user?.role !== 'super_admin' && req.user?.role !== 'superadmin') return res.status(403).json({ error: 'Only super admin can select shops' });
    
    const { shopId } = req.body;
    if (shopId) {
      (req.session as any).selectedShopId = parseInt(shopId);
    } else {
      (req.session as any).selectedShopId = null;
    }
    
    req.session.save((err) => {
      if (err) {
        return res.status(500).json({ error: 'Failed to save session' });
      }
      res.json({ selectedShopId: (req.session as any).selectedShopId });
    });
  });
}
