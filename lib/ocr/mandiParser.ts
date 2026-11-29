import type { ExtractedReceiptData } from './types';

function parseIndianNumber(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const cleaned = String(raw).replace(/[₹,\s]/g, '').replace(/\/-$/, '').trim();
  if (!cleaned) return null;
  const val = parseFloat(cleaned);
  return Number.isFinite(val) ? val : null;
}

/**
 * Parses raw OCR text from an Indian agricultural / Mandi or farm purchase receipt.
 * Employs robust pattern matching, numeric sanitization, and agricultural domain heuristics.
 */
export function parseMandiReceiptText(
  rawText: string,
  ocrConfidence: number = 85
): ExtractedReceiptData {
  const lines = rawText
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);

  const fullText = rawText.replace(/\r/g, ' ');

  // 1. Market / Mandi / Vendor Name
  let market: string | null = null;
  let mandi_location: string | null = null;

  const marketRegex = /(?:APMC|Krishi\s+Upaj\s+Mandi|Mandi\s+Samiti|Anaj\s+Mandi|Grain\s+Market|Mandi\s+Parishad|Agricultural\s+Produce\s+Market)[^\n,\r]*/i;
  const marketMatch = fullText.match(marketRegex);
  if (marketMatch) {
    market = marketMatch[0].trim();
  } else {
    for (let i = 0; i < Math.min(4, lines.length); i++) {
      if (/Mandi|APMC|Samiti|Market|Krishi|Agro|Traders|Fertilizer|Seeds|Kendra|Store|Enterprises/i.test(lines[i])) {
        market = lines[i];
        break;
      }
    }
    if (!market && lines.length > 0 && lines[0].length >= 4 && lines[0].length <= 60 && !/^\d+$/.test(lines[0])) {
      market = lines[0];
    }
  }

  // Mandi Location
  const locationRegex = /(?:New\s+Delhi|Delhi|Mumbai|Vashi|Pune|Nashik|Indore|Ujjain|Bhopal|Jaipur|Kota|Ahmedabad|Rajkot|Karnal|Ambala|Ludhiana|Hapur|Agra|Kanpur|Lucknow|Nagpur|Alwar)/i;
  const locMatch = fullText.match(locationRegex);
  if (locMatch) {
    mandi_location = locMatch[0].trim();
  }

  // 2. Receipt / Bill / Memo Number
  let receipt_number: string | null = null;
  const receiptNoRegex = /(?:Receipt\s*(?:No|#|\.)?|Bill\s*(?:No|#|\.)?|Invoice\s*(?:No|#|\.)?|Lot\s*(?:No|#|\.)?|Memo\s*(?:No|#|\.)?|Voucher\s*(?:No|#|\.)?|Token\s*(?:No|#|\.)?|Bilty\s*(?:No|#|\.)?|Slip\s*(?:No|#|\.)?)[:\s#-]*([A-Za-z0-9\/-]+)/i;
  const receiptMatch = fullText.match(receiptNoRegex);
  if (receiptMatch && receiptMatch[1]) {
    receipt_number = receiptMatch[1].trim();
  }

  // 3. Receipt Date (supports DD/MM/YYYY, YYYY-MM-DD, and DD Mon YYYY)
  let receipt_date: string | null = null;
  const isoDateMatch = fullText.match(/\b(\d{4}[-\/]\d{1,2}[-\/]\d{1,2})\b/);
  const dmyDateMatch = fullText.match(/(?:Date|Dt|दिनांक|तारीख)?[:\s]*(\b\d{1,2}[-\/.]\d{1,2}[-\/.]\d{2,4}\b)/i);
  const textDateMatch = fullText.match(/\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*[\s,]+(\d{4})\b/i);

  if (dmyDateMatch && dmyDateMatch[1]) {
    const rawDate = dmyDateMatch[1].replace(/[-.]/g, '/');
    const parts = rawDate.split('/');
    if (parts.length === 3) {
      const day = parts[0].padStart(2, '0');
      const month = parts[1].padStart(2, '0');
      let year = parts[2];
      if (year.length === 2) year = '20' + year;
      if (Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31) {
        receipt_date = `${year}-${month}-${day}`;
      }
    }
  } else if (isoDateMatch && isoDateMatch[1]) {
    const parts = isoDateMatch[1].replace(/\//g, '-').split('-');
    if (parts.length === 3) {
      receipt_date = `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
    }
  } else if (textDateMatch) {
    const monthMap: Record<string, string> = {
      jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
      jul: '07', aug: '08', sep: '09', sept: '09', oct: '10', nov: '11', dec: '12'
    };
    const m = monthMap[textDateMatch[2].toLowerCase()];
    if (m) {
      receipt_date = `${textDateMatch[3]}-${m}-${textDateMatch[1].padStart(2, '0')}`;
    }
  }

  // 4. Farmer Name
  let farmer_name: string | null = null;
  const farmerRegex = /(?:Farmer\s*Name|Kisan\s*Name|Seller|Customer|Name|कृषक\s*नाम|किसान)[:\s-]*([A-Za-z\s.]+?)(?:\r|\n|$)/i;
  const farmerMatch = fullText.match(farmerRegex);
  if (farmerMatch && farmerMatch[1]) {
    const candidate = farmerMatch[1].trim();
    if (candidate.length > 2 && candidate.length < 50 && !/Commodity|Crop|Vehicle|Date|Receipt/i.test(candidate)) {
      farmer_name = candidate;
    }
  }

  // 5. Vehicle Number
  let vehicle_number: string | null = null;
  const vehicleRegex = /(?:Vehicle\s*(?:No|#|\.)?|गाड़ी\s*नं\.?)[:\s-]*([A-Z]{2}[ -]?[0-9]{1,2}[A-Z]?[ -]?[A-Z]{0,3}[ -]?[0-9]{4})/i;
  const vehicleMatch = fullText.match(vehicleRegex);
  if (vehicleMatch && vehicleMatch[1]) {
    vehicle_number = vehicleMatch[1].trim().replace(/\s+/g, ' ');
  } else {
    const genVehMatch = fullText.match(/\b([A-Z]{2}[ -]?[0-9]{1,2}[A-Z]?[ -]?[A-Z]{0,3}[ -]?[0-9]{4})\b/i);
    if (genVehMatch) {
      vehicle_number = genVehMatch[1].trim();
    }
  }

  // 6. Crop / Commodity / Farm Input
  let commodity: string | null = null;
  const commoditiesMap: Record<string, string> = {
    potato: 'Potato',
    aloo: 'Potato',
    tomato: 'Tomato',
    tamatar: 'Tomato',
    onion: 'Onion',
    pyaz: 'Onion',
    wheat: 'Wheat',
    gehun: 'Wheat',
    gehu: 'Wheat',
    kanak: 'Wheat',
    paddy: 'Paddy',
    dhan: 'Paddy',
    rice: 'Rice',
    chawal: 'Rice',
    basmati: 'Rice',
    soybean: 'Soybean',
    soyabean: 'Soybean',
    mustard: 'Mustard',
    sarson: 'Mustard',
    cotton: 'Cotton',
    kapas: 'Cotton',
    gram: 'Gram',
    chana: 'Gram',
    maize: 'Maize',
    makka: 'Makka',
    bajra: 'Bajra',
    garlic: 'Garlic',
    lahsun: 'Garlic',
    ginger: 'Ginger',
    adrak: 'Ginger',
    turmeric: 'Turmeric',
    haldi: 'Turmeric',
    sugarcane: 'Sugarcane',
    ganna: 'Sugarcane',
    groundnut: 'Groundnut',
    moongfali: 'Groundnut',
    moong: 'Moong',
    urad: 'Urad',
    toor: 'Toor',
    arhar: 'Arhar',
    chilli: 'Chilli',
    mirch: 'Chilli',
    jeera: 'Cumin',
    cumin: 'Cumin',
    urea: 'Urea',
    dap: 'DAP',
    npk: 'NPK',
    fertilizer: 'Fertilizer',
    seeds: 'Seeds',
    pesticide: 'Pesticide'
  };

  for (const [key, val] of Object.entries(commoditiesMap)) {
    const regex = new RegExp(`\\b${key}\\b`, 'i');
    if (regex.test(fullText)) {
      commodity = val;
      break;
    }
  }

  // Fallback commodity extraction from explicit label if not in dictionary
  if (!commodity) {
    const commLabelMatch = fullText.match(/(?:Commodity|Crop|Item|Product|Description|फसल)[:\s\/-]*([A-Za-z][A-Za-z0-9\s()\/-]{2,35})/i);
    if (commLabelMatch && commLabelMatch[1]) {
      const candidate = commLabelMatch[1].split('\n')[0].trim();
      if (candidate && !/Quantity|Rate|Amount|Price|Total/i.test(candidate)) {
        commodity = candidate;
      }
    }
  }

  // 7. Variety / Grade
  let variety: string | null = null;
  const varietyRegex = /(?:Variety|Grade|प्रकार|किस्म)[:\s-]*([A-Za-z0-9\s-]+?)(?:\r|\n|$)/i;
  const varietyMatch = fullText.match(varietyRegex);
  if (varietyMatch && varietyMatch[1]) {
    const v = varietyMatch[1].trim();
    if (!/Quantity|Rate|Crop|Price/i.test(v) && v.length < 30) {
      variety = v;
    }
  }

  // 8. Quantity & Unit
  let quantity: number | null = null;
  let unit: string = 'Quintal';

  const qtyLineMatch = fullText.match(/(?:Quantity|Qty|Net\s*Weight|Weight|Wt|वजन|मात्रा)[:\s-]*([\d,]+(?:\.\d+)?)\s*(Kg|Kgs|Kilogram|Quintal|Qtl|Q|MT|Tonne|Ton|Bag|Bags|Bori|Katta|Litre|Ltr|L)?/i);
  if (qtyLineMatch) {
    quantity = parseIndianNumber(qtyLineMatch[1]);
    if (qtyLineMatch[2]) {
      const u = qtyLineMatch[2].toLowerCase();
      if (u.startsWith('kg')) unit = 'Kg';
      else if (u.startsWith('q')) unit = 'Quintal';
      else if (u.startsWith('mt') || u.startsWith('t')) unit = 'Tonne';
      else if (u.startsWith('b') || u.startsWith('k')) unit = 'Bags';
      else if (u.startsWith('l')) unit = 'Litre';
    }
  }

  if (!quantity) {
    const standaloneWeight = fullText.match(/\b([\d,]{2,8}(?:\.\d+)?)\s*(Kg|Kgs|Quintal|Qtl|Bags?)\b/i);
    if (standaloneWeight) {
      quantity = parseIndianNumber(standaloneWeight[1]);
      const u = standaloneWeight[2].toLowerCase();
      unit = u.startsWith('kg') ? 'Kg' : u.startsWith('b') ? 'Bags' : 'Quintal';
    }
  }

  // 9. Rate / Price per unit
  let price_per_unit: number | null = null;
  const rateRegex = /(?:Rate|Price|दर|भाव|Bhav|Dar)[:\s\/-]*(?:₹|Rs\.?|INR)?\s*([\d,]+(?:\.\d+)?)/i;
  const rateMatch = fullText.match(rateRegex);
  if (rateMatch && rateMatch[1]) {
    price_per_unit = parseIndianNumber(rateMatch[1]);
  } else {
    const perUnitMatch = fullText.match(/([\d,]{2,7}(?:\.\d+)?)\s*(?:\/|per)\s*(?:Quintal|Qtl|Kg|Bag|Q)/i);
    if (perUnitMatch) {
      price_per_unit = parseIndianNumber(perUnitMatch[1]);
    }
  }

  // 10. Gross Amount, Commission, Deductions
  let gross_amount: number | null = null;
  const grossRegex = /(?:Gross\s*Amount|Sub\s*Total|Subtotal|Gross\s*Total|सकल\s*राशि)[:\s-]*(?:₹|Rs\.?|INR)?\s*([\d,]+(?:\.\d+)?)/i;
  const grossMatch = fullText.match(grossRegex);
  if (grossMatch) {
    gross_amount = parseIndianNumber(grossMatch[1]);
  }

  let commission: number | null = null;
  const commRegex = /(?:Commission|Mandi\s*Fee|Market\s*Fee|आढ़त|शुल्क|Charges)[:\s-]*(?:₹|Rs\.?|INR)?\s*([\d,]+(?:\.\d+)?)/i;
  const commMatch = fullText.match(commRegex);
  if (commMatch) {
    commission = parseIndianNumber(commMatch[1]);
  }

  let deductions: number | null = 0;
  const dedRegex = /(?:Deductions|Discount|कटौती|Labor|Labour|Hamali)[:\s-]*(?:₹|Rs\.?|INR)?\s*([\d,]+(?:\.\d+)?)/i;
  const dedMatch = fullText.match(dedRegex);
  if (dedMatch) {
    deductions = parseIndianNumber(dedMatch[1]);
  }

  // 11. Net Payable Amount (supports both Mandi slips and general farm bills)
  let net_amount: number | null = null;
  const netRegex = /(?:Net\s*(?:Payable)?\s*(?:Amount|Total)?|Grand\s*Total|Total\s*(?:Payable|Amount)|Amount\s*Payable|Final\s*Amount|Bill\s*Amount|Amount\s*Paid|Total|शुद्ध\s*राशि|कुल\s*देय\s*राशि|कुल\s*राशि|देय\s*राशि)[:\s-]*(?:₹|Rs\.?|INR)?\s*([\d,]+(?:\.\d+)?)/i;
  const netMatch = fullText.match(netRegex);
  if (netMatch) {
    net_amount = parseIndianNumber(netMatch[1]);
  }

  // Fallback: look for currency-prefixed amounts like ₹ 15,000 or Rs. 2500
  if (!net_amount) {
    const currencyMatches = [...fullText.matchAll(/(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d+)?)/gi)]
      .map(m => parseIndianNumber(m[1]))
      .filter((n): n is number => n !== null && n > 0);
    if (currencyMatches.length > 0) {
      net_amount = Math.max(...currencyMatches);
    }
  }

  // 12. Mathematical Cross-Validation & Disambiguation
  let math_verified = false;
  if (quantity && price_per_unit) {
    let effectiveUnits = quantity;
    if (unit.toLowerCase() === 'kg' && price_per_unit > 200) {
      // Mandi rates over 200 are typically per Quintal when weight is in Kg
      effectiveUnits = quantity / 100;
    }

    const calculatedGross = Math.round(effectiveUnits * price_per_unit);

    if (gross_amount && Math.abs(calculatedGross - gross_amount) <= Math.max(10, gross_amount * 0.02)) {
      math_verified = true;
    } else if (!gross_amount) {
      gross_amount = calculatedGross;
      math_verified = true;
    }

    if (!net_amount && gross_amount) {
      const totalDeductions = (commission || 0) + (deductions || 0);
      net_amount = gross_amount - totalDeductions;
    } else if (net_amount && gross_amount) {
      const diff = gross_amount - net_amount;
      if (diff > 0 && (!commission || commission === 0)) {
        commission = diff;
      }
      math_verified = true;
    }
  }

  // Field-level confidence estimation (only score extracted fields strongly; don't penalize absent optional fields)
  const field_confidences: Record<string, number> = {};
  if (market) field_confidences.market = 90;
  if (commodity) field_confidences.commodity = 95;
  if (variety) field_confidences.variety = 85;
  if (quantity) field_confidences.quantity = math_verified ? 96 : 88;
  if (quantity && unit) field_confidences.unit = 90;
  if (price_per_unit) field_confidences.price_per_unit = math_verified ? 95 : 85;
  if (net_amount ?? gross_amount) field_confidences.net_amount = math_verified ? 97 : 88;
  if (receipt_date) field_confidences.receipt_date = 90;
  if (receipt_number) field_confidences.receipt_number = 92;
  if (farmer_name) field_confidences.farmer_name = 88;

  const extractedCount = Object.keys(field_confidences).length;
  const hasAmount = net_amount !== null || gross_amount !== null;
  const clampedOcrConf = Math.min(100, Math.max(30, Number(ocrConfidence) || 60));

  let overallConfidence: number;
  if (extractedCount === 0) {
    overallConfidence = rawText.trim().length > 20 ? Math.min(45, Math.round(clampedOcrConf * 0.5)) : 15;
  } else {
    const avgExtracted =
      Object.values(field_confidences).reduce((sum, val) => sum + val, 0) / extractedCount;
    const coverageBonus = Math.min(1, (extractedCount + (hasAmount ? 2 : 0)) / 5);
    overallConfidence = Math.round(
      (avgExtracted * 0.55 + clampedOcrConf * 0.45) * (0.8 + 0.2 * coverageBonus)
    );
  }

  return {
    market,
    mandi_location,
    farmer_name,
    farmer_id: null,
    receipt_number,
    receipt_date,
    commodity,
    variety,
    quantity,
    unit,
    price_per_unit,
    gross_amount,
    commission,
    deductions,
    net_amount,
    buyer_name: null,
    seller_name: null,
    vehicle_number,
    confidence: Math.min(100, Math.max(10, overallConfidence)),
    field_confidences,
    math_verified,
    raw_text: rawText,
    engine_used: 'tesseract'
  };
}
