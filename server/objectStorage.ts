import { Storage, File } from "@google-cloud/storage";
import { Response } from "express";
import { randomUUID } from "crypto";

const REPLIT_SIDECAR_ENDPOINT = "http://127.0.0.1:1106";

// The object storage client is used to interact with the object storage service.
export const objectStorageClient = new Storage({
  credentials: {
    audience: "replit",
    subject_token_type: "access_token",
    token_url: `${REPLIT_SIDECAR_ENDPOINT}/token`,
    type: "external_account",
    credential_source: {
      url: `${REPLIT_SIDECAR_ENDPOINT}/credential`,
      format: {
        type: "json",
        subject_token_field_name: "access_token",
      },
    },
    universe_domain: "googleapis.com",
  },
  projectId: "",
});

export class ObjectNotFoundError extends Error {
  constructor() {
    super("Object not found");
    this.name = "ObjectNotFoundError";
    Object.setPrototypeOf(this, ObjectNotFoundError.prototype);
  }
}

// The object storage service is used to interact with the object storage service.
export class ObjectStorageService {
  constructor() {}

  // Gets the private object directory.
  getPrivateObjectDir(): string {
    const dir = process.env.PRIVATE_OBJECT_DIR || "";
    if (!dir) {
      throw new Error(
        "PRIVATE_OBJECT_DIR not set. Create a bucket in 'Object Storage' " +
          "tool and set PRIVATE_OBJECT_DIR env var."
      );
    }
    return dir;
  }

  // Gets the upload URL for an object entity.
  async getObjectEntityUploadURL(): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    if (!privateObjectDir) {
      throw new Error(
        "PRIVATE_OBJECT_DIR not set. Create a bucket in 'Object Storage' " +
          "tool and set PRIVATE_OBJECT_DIR env var."
      );
    }

    const objectId = randomUUID();
    const fullPath = `${privateObjectDir}/bills/${objectId}.png`;

    const { bucketName, objectName } = parseObjectPath(fullPath);

    // Sign URL for PUT method with TTL
    return signObjectURL({
      bucketName,
      objectName,
      method: "PUT",
      ttlSec: 900,
    });
  }

  // Upload image buffer directly to object storage
  async uploadBillImage(imageBuffer: Buffer, billNo: string): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const objectId = `bill-${billNo}-${Date.now()}`;
    const fullPath = `${privateObjectDir}/bills/${objectId}.jpg`;
    
    const { bucketName, objectName } = parseObjectPath(fullPath);
    const bucket = objectStorageClient.bucket(bucketName);
    const file = bucket.file(objectName);

    try {
      await file.save(imageBuffer, {
        metadata: {
          contentType: 'image/jpeg',
        },
      });

      // Generate public URL for the uploaded image
      const publicUrl = await signObjectURL({
        bucketName,
        objectName,
        method: "GET",
        ttlSec: 86400, // 24 hours
      });

      console.log(`Bill image uploaded successfully: ${publicUrl}`);
      return publicUrl;
    } catch (error) {
      console.error('Error uploading bill image:', error);
      throw error;
    }
  }

  // Upload SVG image buffer to object storage
  async uploadBillImageSVG(svgBuffer: Buffer, billNo: string): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const objectId = `bill-${billNo}-${Date.now()}`;
    const fullPath = `${privateObjectDir}/bills/${objectId}.svg`;
    
    const { bucketName, objectName } = parseObjectPath(fullPath);
    const bucket = objectStorageClient.bucket(bucketName);
    const file = bucket.file(objectName);

    try {
      await file.save(svgBuffer, {
        metadata: {
          contentType: 'image/svg+xml',
        },
      });

      // Generate public URL for the uploaded SVG
      const publicUrl = await signObjectURL({
        bucketName,
        objectName,
        method: "GET",
        ttlSec: 86400, // 24 hours
      });

      console.log(`Bill SVG uploaded successfully: ${publicUrl}`);
      return publicUrl;
    } catch (error) {
      console.error('Error uploading bill SVG:', error);
      throw error;
    }
  }

  // Upload PDF buffer directly to object storage
  async uploadSupplierBillPdf(pdfBuffer: Buffer, billNo: string, supplierName: string): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    const sanitizedSupplierName = supplierName.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 30);
    const objectId = `supplier-bill-${billNo}-${sanitizedSupplierName}-${Date.now()}`;
    const fullPath = `${privateObjectDir}/supplier-bills/${objectId}.pdf`;
    
    const { bucketName, objectName } = parseObjectPath(fullPath);
    const bucket = objectStorageClient.bucket(bucketName);
    const file = bucket.file(objectName);

    try {
      await file.save(pdfBuffer, {
        metadata: {
          contentType: 'application/pdf',
        },
      });

      // Generate public URL for the uploaded PDF (7 days validity)
      const publicUrl = await signObjectURL({
        bucketName,
        objectName,
        method: "GET",
        ttlSec: 86400 * 7, // 7 days
      });

      console.log(`Supplier bill PDF uploaded successfully: ${publicUrl}`);
      return publicUrl;
    } catch (error) {
      console.error('Error uploading supplier bill PDF:', error);
      throw error;
    }
  }

  // Get public URL for a bill image
  async getBillImageUrl(billNo: string): Promise<string | null> {
    const privateObjectDir = this.getPrivateObjectDir();
    
    try {
      const { bucketName } = parseObjectPath(privateObjectDir);
      const bucket = objectStorageClient.bucket(bucketName);
      
      // List files with bill prefix
      const [files] = await bucket.getFiles({
        prefix: `${privateObjectDir.split('/').pop()}/bills/bill-${billNo}`,
      });

      if (files.length === 0) {
        return null;
      }

      // Get the most recent file
      const latestFile = files.sort((a, b) => 
        new Date(b.metadata.timeCreated || 0).getTime() - new Date(a.metadata.timeCreated || 0).getTime()
      )[0];

      // Generate public URL
      return await signObjectURL({
        bucketName,
        objectName: latestFile.name,
        method: "GET",
        ttlSec: 86400, // 24 hours
      });
    } catch (error) {
      console.error('Error getting bill image URL:', error);
      return null;
    }
  }
}

function parseObjectPath(path: string): {
  bucketName: string;
  objectName: string;
} {
  if (!path.startsWith("/")) {
    path = `/${path}`;
  }
  const pathParts = path.split("/");
  if (pathParts.length < 3) {
    throw new Error("Invalid path: must contain at least a bucket name");
  }

  const bucketName = pathParts[1];
  const objectName = pathParts.slice(2).join("/");

  return {
    bucketName,
    objectName,
  };
}

async function signObjectURL({
  bucketName,
  objectName,
  method,
  ttlSec,
}: {
  bucketName: string;
  objectName: string;
  method: "GET" | "PUT" | "DELETE" | "HEAD";
  ttlSec: number;
}): Promise<string> {
  const request = {
    bucket_name: bucketName,
    object_name: objectName,
    method,
    expires_at: new Date(Date.now() + ttlSec * 1000).toISOString(),
  };
  const response = await fetch(
    `${REPLIT_SIDECAR_ENDPOINT}/object-storage/signed-object-url`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(request),
    }
  );
  if (!response.ok) {
    throw new Error(
      `Failed to sign object URL, errorcode: ${response.status}, ` +
        `make sure you're running on Replit`
    );
  }

  const { signed_url: signedURL } = await response.json();
  return signedURL;
}

export const objectStorageService = new ObjectStorageService();