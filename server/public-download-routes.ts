import type { Express } from "express";
import { createServer, type Server } from "http";
import path from "path";
import fs from "fs";

export async function registerPublicDownloadRoutes(app: Express): Promise<void> {
  // Serve deployment package publicly
  app.get("/download/fish-trading-pos-deployment.tar.gz", (req, res) => {
    const filePath = path.join(process.cwd(), "fish-trading-pos-deployment.tar.gz");
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "Deployment file not found" });
    }

    const stat = fs.statSync(filePath);
    
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', 'attachment; filename="fish-trading-pos-deployment.tar.gz"');
    res.setHeader('Content-Length', stat.size);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    
    const readStream = fs.createReadStream(filePath);
    readStream.pipe(res);
  });

  // Download info endpoint
  app.get("/download/info", (req, res) => {
    const filePath = path.join(process.cwd(), "fish-trading-pos-deployment.tar.gz");
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "Deployment file not found" });
    }

    const stat = fs.statSync(filePath);
    
    res.json({
      filename: "fish-trading-pos-deployment.tar.gz",
      size: stat.size,
      sizeFormatted: `${Math.round(stat.size / 1024)}KB`,
      downloadUrl: `/download/fish-trading-pos-deployment.tar.gz`,
      lastModified: stat.mtime,
      description: "Complete Fish Trading POS system deployment package",
      contents: [
        "Complete React + Node.js application",
        "123 customer records migrated",
        "25 fish products with Tamil/English names", 
        "WhatsApp integration configured",
        "Multi-user role system",
        "Automated Hostinger VPS deployment scripts",
        "Complete documentation and setup guides"
      ]
    });
  });
}