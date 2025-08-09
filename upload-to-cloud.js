import { Storage } from '@google-cloud/storage';
import fs from 'fs';
import path from 'path';

const REPLIT_SIDECAR_ENDPOINT = "http://127.0.0.1:1106";

const objectStorageClient = new Storage({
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

async function uploadDeploymentFile() {
  try {
    const bucketName = 'replit-objstore-9dc636d5-cd99-4db8-b6ae-44f453a37d54';
    const fileName = 'fish-trading-pos-deployment.tar.gz';
    const localFilePath = path.join(process.cwd(), fileName);
    const cloudFileName = `public/${fileName}`;

    console.log('Uploading deployment file to cloud storage...');
    
    const bucket = objectStorageClient.bucket(bucketName);
    const file = bucket.file(cloudFileName);

    const uploadResult = await bucket.upload(localFilePath, {
      destination: cloudFileName,
      metadata: {
        metadata: {
          'Content-Type': 'application/gzip',
          'Cache-Control': 'public, max-age=3600',
          'description': 'Fish Trading POS Complete Deployment Package',
          'version': '2.0',
          'contents': 'Complete React+Node.js app, 123 customers, 25 products, WhatsApp integration'
        }
      }
    });

    console.log('✅ File uploaded successfully!');
    
    // Generate signed URL for public access
    const signedUrlRequest = {
      bucket_name: bucketName,
      object_name: cloudFileName,
      method: 'GET',
      expires_at: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(), // 1 year
    };

    const response = await fetch(
      `${REPLIT_SIDECAR_ENDPOINT}/object-storage/signed-object-url`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(signedUrlRequest),
      }
    );

    if (!response.ok) {
      throw new Error(`Failed to generate signed URL: ${response.status}`);
    }

    const { signed_url: signedURL } = await response.json();
    
    console.log('\n🔗 PUBLIC DOWNLOAD LINK:');
    console.log(signedURL);
    console.log('\n📦 File Details:');
    console.log(`- File: ${fileName}`);
    console.log(`- Size: ${Math.round(fs.statSync(localFilePath).size / 1024)}KB`);
    console.log('- Contents: Complete Fish Trading POS deployment package');
    console.log('- Expiry: 1 year from now');
    
    return signedURL;
    
  } catch (error) {
    console.error('❌ Upload failed:', error.message);
    throw error;
  }
}

// Run upload
uploadDeploymentFile().catch(console.error);