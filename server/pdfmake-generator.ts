import pdf from 'html-pdf';

export const generateSupplierBillPDF = (data: any): Promise<Buffer> => {
  return new Promise((resolve, reject) => {
    const {
      billNumber,
      supplierName,
      supplierMobile,
      date,
      items,
      salesTotal,
      commissionPercent,
      commissionAmount,
      marketFee,
      transport,
      iceCharges,
      boxCharges,
      netAmount,
      shopName = 'KMM FISH TRADERS',
      shopContact = '9994646156, 7358337470'
    } = data;

    const itemRows = items.map((item: any, index: number) => `
      <tr>
        <td style="border: 1px solid #ddd; padding: 10px; text-align: center;">${index + 1}</td>
        <td style="border: 1px solid #ddd; padding: 10px;">${item.productName}</td>
        <td style="border: 1px solid #ddd; padding: 10px; text-align: right;">${Number(item.quantity).toFixed(2)}</td>
        <td style="border: 1px solid #ddd; padding: 10px; text-align: right;">₹${Number(item.price).toFixed(2)}</td>
        <td style="border: 1px solid #ddd; padding: 10px; text-align: right;">₹${Number(item.total).toFixed(2)}</td>
      </tr>
    `).join('');

    const totalDeductions = Number(commissionAmount) + Number(marketFee) + Number(transport) + Number(iceCharges) + Number(boxCharges);

    const html = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        body {
            font-family: Arial, sans-serif;
            font-size: 12px;
            line-height: 1.4;
            color: #333;
            padding: 20px;
        }
        .header {
            text-align: center;
            margin-bottom: 25px;
            border-bottom: 3px solid #2c3e50;
            padding-bottom: 15px;
        }
        .company-name {
            font-size: 24px;
            font-weight: bold;
            color: #2c3e50;
            margin-bottom: 5px;
        }
        .bill-title {
            font-size: 18px;
            color: #e74c3c;
            font-weight: 600;
            margin-top: 10px;
        }
        .bill-info {
            display: flex;
            justify-content: space-between;
            margin-bottom: 20px;
            padding: 15px;
            background: #f8f9fa;
            border-radius: 5px;
        }
        .info-label {
            font-weight: bold;
            color: #555;
            margin-bottom: 5px;
        }
        table {
            width: 100%;
            border-collapse: collapse;
            margin: 20px 0;
        }
        th {
            background: linear-gradient(135deg, #2c3e50, #34495e);
            color: white;
            font-weight: bold;
            padding: 12px 10px;
            text-align: left;
            border: 1px solid #2c3e50;
        }
        th:last-child, td:last-child {
            text-align: right;
        }
        tr:nth-child(even) {
            background-color: #f8f9fa;
        }
        .charges-section {
            margin-top: 20px;
            padding: 15px;
            background: #fff3e0;
            border-radius: 5px;
            border-left: 4px solid #ff9800;
        }
        .charges-row {
            display: flex;
            justify-content: space-between;
            padding: 8px 0;
            border-bottom: 1px dashed #ddd;
        }
        .charges-row:last-child {
            border-bottom: none;
        }
        .charges-section h3 {
            margin-bottom: 10px;
            color: #e65100;
            font-size: 14px;
        }
        .net-amount-section {
            margin-top: 20px;
            padding: 20px;
            background: #e8f5e9;
            border-radius: 5px;
            border: 2px solid #4caf50;
            text-align: center;
        }
        .net-amount {
            font-size: 24px;
            font-weight: bold;
            color: #2e7d32;
        }
        .net-amount-label {
            font-size: 14px;
            color: #555;
            margin-bottom: 5px;
        }
        .footer {
            margin-top: 30px;
            text-align: center;
            font-size: 10px;
            color: #7f8c8d;
            border-top: 1px solid #ddd;
            padding-top: 15px;
        }
        .footer p {
            margin: 5px 0;
        }
    </style>
</head>
<body>
    <div class="header">
        <div class="company-name">${shopName}</div>
        <div class="bill-title">SUPPLIER BILL</div>
    </div>
    
    <div class="bill-info">
        <div>
            <div class="info-label">Supplier: ${supplierName}</div>
            <div class="info-label">Mobile: ${supplierMobile || 'N/A'}</div>
        </div>
        <div style="text-align: right;">
            <div class="info-label">Bill No: ${billNumber}</div>
            <div class="info-label">Date: ${date}</div>
        </div>
    </div>
    
    <table>
        <thead>
            <tr>
                <th style="width: 8%;">S.No</th>
                <th style="width: 40%;">Product</th>
                <th style="width: 15%;">Quantity</th>
                <th style="width: 17%;">Rate</th>
                <th style="width: 20%;">Amount</th>
            </tr>
        </thead>
        <tbody>
            ${itemRows}
            <tr style="background-color: #e3f2fd; font-weight: bold;">
                <td colspan="4" style="border: 1px solid #ddd; padding: 10px; text-align: right;">Sales Total:</td>
                <td style="border: 1px solid #ddd; padding: 10px; text-align: right;">₹${Number(salesTotal).toFixed(2)}</td>
            </tr>
        </tbody>
    </table>
    
    <div class="charges-section">
        <h3>Deductions</h3>
        <div class="charges-row">
            <span>Commission (${commissionPercent}%)</span>
            <span>₹${Number(commissionAmount).toFixed(2)}</span>
        </div>
        <div class="charges-row">
            <span>Market Fee</span>
            <span>₹${Number(marketFee).toFixed(2)}</span>
        </div>
        <div class="charges-row">
            <span>Transport</span>
            <span>₹${Number(transport).toFixed(2)}</span>
        </div>
        <div class="charges-row">
            <span>Ice Charges</span>
            <span>₹${Number(iceCharges).toFixed(2)}</span>
        </div>
        <div class="charges-row">
            <span>Box Charges</span>
            <span>₹${Number(boxCharges).toFixed(2)}</span>
        </div>
        <div class="charges-row" style="font-weight: bold; border-top: 2px solid #ff9800; padding-top: 10px;">
            <span>Total Deductions</span>
            <span>₹${totalDeductions.toFixed(2)}</span>
        </div>
    </div>
    
    <div class="net-amount-section">
        <div class="net-amount-label">NET AMOUNT PAYABLE TO SUPPLIER</div>
        <div class="net-amount">₹${Number(netAmount).toFixed(2)}</div>
    </div>
    
    <div class="footer">
        <p>This is a computer-generated bill.</p>
        <p>Contact: ${shopContact}</p>
        <p>${shopName}</p>
    </div>
</body>
</html>
    `;

    const options = {
      format: 'A4',
      orientation: 'portrait',
      type: 'application/pdf'
    };

    pdf.create(html, options).toBuffer((err: Error | null, buffer: Buffer) => {
      if (err) {
        reject(err);
      } else {
        resolve(buffer);
      }
    });
  });
};
