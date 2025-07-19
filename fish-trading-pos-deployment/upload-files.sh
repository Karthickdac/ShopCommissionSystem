#!/bin/bash

# Upload Fish Trading POS files to Hostinger VPS
# Run this script from your local machine where the project files are located

# Color codes
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${GREEN}🐟 Fish Trading POS - File Upload Script${NC}"
echo "================================================"

# Get VPS details
read -p "Enter your VPS IP address: " VPS_IP
read -p "Enter your VPS username (usually 'root'): " VPS_USER

if [ -z "$VPS_IP" ] || [ -z "$VPS_USER" ]; then
    echo -e "${RED}Error: VPS IP and username are required${NC}"
    exit 1
fi

# Check if we're in the project directory
if [ ! -f "package.json" ]; then
    echo -e "${RED}Error: Run this script from your project root directory (where package.json is located)${NC}"
    exit 1
fi

echo -e "${YELLOW}Uploading files to VPS...${NC}"

# Create application directory on VPS
ssh $VPS_USER@$VPS_IP "mkdir -p /var/www/fish-trading"

# Upload all project files except node_modules and .git
echo -e "${GREEN}Uploading project files...${NC}"
rsync -avz --progress \
    --exclude 'node_modules' \
    --exclude '.git' \
    --exclude 'dist' \
    --exclude '.env*' \
    --exclude '*.log' \
    --exclude '.replit*' \
    ./ $VPS_USER@$VPS_IP:/var/www/fish-trading/

if [ $? -eq 0 ]; then
    echo -e "${GREEN}✓ Files uploaded successfully!${NC}"
    echo
    echo -e "${YELLOW}Next steps:${NC}"
    echo "1. SSH into your VPS: ssh $VPS_USER@$VPS_IP"
    echo "2. Run the deployment script: sudo bash /var/www/fish-trading/deploy-hostinger.sh"
    echo
else
    echo -e "${RED}✗ Upload failed. Please check your VPS connection.${NC}"
    exit 1
fi