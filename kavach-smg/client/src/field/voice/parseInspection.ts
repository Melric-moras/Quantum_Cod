import type {
  CashGoods,
  DocumentRow,
  Movement,
  Passenger,
  Reason,
  Result,
  VehicleType,
} from '@shared/types';

export interface VoiceParsedFields {
  vehicle_no?: string;
  vehicle_type?: VehicleType;
  movement?: Movement;
  source?: string;
  destination?: string;
  result?: Result;
  driver_name?: string;
  driver_phone?: string;
  licence_no?: string;
  passenger_count?: number;
  passengers?: Passenger[];
  purpose?: string;
  remarks?: string;
  documents?: DocumentRow[];
  cash_goods?: CashGoods[];
  reason?: Reason;
  case_no?: number;
}

export type VoiceAccordionKey = 'driver' | 'travel' | 'documents' | 'cash_goods' | 'seizure';

export interface VoiceParseResult {
  fields: VoiceParsedFields;
  filled: string[];
  cleared: string[];
  accordions: VoiceAccordionKey[];
  unmatched: string[];
  warnings: string[];
  has_id_number: boolean;
  incomplete_plate: boolean;
}

const NATO_MAP: Record<string, string> = {
  alpha: 'A',
  alfa: 'A',
  bravo: 'B',
  charlie: 'C',
  delta: 'D',
  echo: 'E',
  foxtrot: 'F',
  golf: 'G',
  hotel: 'H',
  india: 'I',
  juliet: 'J',
  juliett: 'J',
  kilo: 'K',
  lima: 'L',
  mike: 'M',
  november: 'N',
  oscar: 'O',
  papa: 'P',
  quebec: 'Q',
  romeo: 'R',
  sierra: 'S',
  tango: 'T',
  uniform: 'U',
  victor: 'V',
  whiskey: 'W',
  whisky: 'W',
  xray: 'X',
  'x-ray': 'X',
  yankee: 'Y',
  zulu: 'Z',
};

const SMALL_NUMBERS: Record<string, number> = {
  zero: 0,
  oh: 0,
  nil: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const TENS_NUMBERS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const ORDINAL_INDEX: Record<string, number> = {
  first: 1,
  one: 1,
  '1': 1,
  second: 2,
  two: 2,
  '2': 2,
  third: 3,
  three: 3,
  '3': 3,
  fourth: 4,
  four: 4,
  '4': 4,
  fifth: 5,
  five: 5,
  '5': 5,
  sixth: 6,
  six: 6,
  '6': 6,
  seventh: 7,
  seven: 7,
  '7': 7,
  eighth: 8,
  eight: 8,
  '8': 8,
  ninth: 9,
  nine: 9,
  '9': 9,
  tenth: 10,
  ten: 10,
  '10': 10,
};

const INDIAN_STATE_CODES = new Set([
  'AN', 'AP', 'AR', 'AS', 'BR', 'CG', 'CH', 'DD', 'DL', 'DN',
  'GA', 'GJ', 'HP', 'HR', 'JH', 'JK', 'KA', 'KL', 'LA', 'LD',
  'MH', 'ML', 'MN', 'MP', 'MZ', 'NL', 'OD', 'OR', 'PB', 'PY',
  'RJ', 'SK', 'TN', 'TR', 'TS', 'UK', 'UP', 'WB',
]);

const STANDARD_INDIAN_PLATE_RE = /^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/;
const VALID_PLATE_RE = /^[A-Z0-9]{4,12}$/;

const VEHICLE_TYPE_SYNONYMS: Array<[RegExp, VehicleType]> = [
  [/\b(?:two[\s-]?wheeler|2[\s-]?wheeler|motorcycle|motorbike|scooter|scooty|bike)\b/i, 'two_wheeler'],
  [/\b(?:mini[\s-]?bus|bus)\b/i, 'bus'],
  [/\b(?:truck|lorry|tipper|tanker|container)\b/i, 'truck'],
  [/\b(?:car|suv|sedan|hatchback|van|jeep|innova|swift|bolero)\b/i, 'car'],
];

const MOVEMENT_SYNONYMS: Array<[RegExp, Movement]> = [
  [/\b(?:entry|entering|incoming|inbound)\b/i, 'entry'],
  [/\b(?:exit|exiting|outgoing|outbound)\b/i, 'exit'],
];

const RESULT_SYNONYMS: Array<[RegExp, Result]> = [
  [/\bemergency(?:\s+pass)?\b/i, 'emergency'],
  [/\b(?:seized|seizure)\b/i, 'seized'],
  [/\b(?:cleared|clear)\b/i, 'clear'],
];

const REASON_SYNONYMS: Array<[RegExp, Reason]> = [
  [/\bsuspicious(?:\s+activity)?\b/i, 'suspicious_activity'],
  [/\b(?:liquor|alcohol|booze|beer|whisky|whiskey|bottles?)\b/i, 'liquor'],
  [/\b(?:documents?|docs?|papers?)\b/i, 'document'],
  [/\bcash\b/i, 'cash'],
  [/\bgoods\b/i, 'goods'],
  [/\bother\b/i, 'other'],
];

const DOC_TYPE_SYNONYMS: Array<[RegExp, DocumentRow['doc_type']]> = [
  [/\b(?:aadhaar|aadhar|adhar|uid)\b/i, 'aadhaar'],
  [/\b(?:driving\s+licen[cs]e|licen[cs]e|dl)\b/i, 'licence'],
  [/\b(?:pollution|puc)\b/i, 'pollution'],
  [/\binsurance\b/i, 'insurance'],
  [/\bpermit\b/i, 'permit'],
  [/\b(?:rc|registration\s+certificate)\b/i, 'rc'],
];

const DOC_STATUS_SYNONYMS: Array<[RegExp, DocumentRow['doc_status']]> = [
  [/\bmismatch(?:ed)?\b/i, 'mismatch'],
  [/\bmissing\b/i, 'missing'],
  [/\bexpired\b/i, 'expired'],
  [/\bvalid\b/i, 'valid'],
];

const MONTHS: Record<string, string> = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12',
};

const CLEAR_TARGET_MAP: Array<[RegExp, string]> = [
  [/^(?:vehicle\s*(?:number|no\.?|plate)|number\s*plate|plate)$/i, 'vehicle_no'],
  [/^vehicle\s+type$/i, 'vehicle_type'],
  [/^(?:movement|direction)$/i, 'movement'],
  [/^(?:source|origin|from)$/i, 'source'],
  [/^(?:destination|dest)$/i, 'destination'],
  [/^(?:result|status)$/i, 'result'],
  [/^(?:driver(?:'s)?\s+name|driver)$/i, 'driver_name'],
  [/^(?:driver(?:'s)?\s+phone|phone|mobile|contact)$/i, 'driver_phone'],
  [/^(?:driving\s+)?licen[cs]e(?:\s*(?:number|no\.?))?$/i, 'licence_no'],
  [/^(?:passenger\s+count|total\s+passengers)$/i, 'passenger_count'],
  [/^passengers$/i, 'passengers'],
  [/^purpose$/i, 'purpose'],
  [/^(?:remarks|notes?)$/i, 'remarks'],
  [/^documents?$/i, 'documents'],
  [/^(?:cash\s+amount|cash)$/i, 'cash_amount'],
  [/^goods\s+value$/i, 'goods_value'],
  [/^goods\s+type$/i, 'goods_type'],
  [/^(?:quantity|qty)$/i, 'quantity'],
  [/^(?:owner(?:'s)?\s+name|owner)$/i, 'owner_name'],
  [/^(?:proof(?:\s+status)?)$/i, 'proof_status'],
  [/^(?:cash\s+(?:and|&)\s+goods|items?)$/i, 'cash_goods'],
  [/^reason$/i, 'reason'],
  [/^case\s*(?:number|no\.?|#)$/i, 'case_no'],
];

type AnchorKind =
  | 'clear_cmd'
  | 'vehicle_no'
  | 'vehicle_type'
  | 'movement'
  | 'source'
  | 'destination'
  | 'result'
  | 'driver_phone'
  | 'licence_no'
  | 'driver_name'
  | 'passenger_count'
  | 'passenger_id_number'
  | 'passenger_id_type'
  | 'passenger_name'
  | 'purpose'
  | 'remarks'
  | 'doc_type'
  | 'doc_number'
  | 'doc_expiry'
  | 'doc_status'
  | 'cash_amount'
  | 'goods_value'
  | 'goods_type'
  | 'quantity'
  | 'owner_name'
  | 'proof_status'
  | 'reason'
  | 'case_no';

const IDX_GROUP = '(one|two|three|four|five|six|seven|eight|nine|ten|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\\d+)';

interface AnchorPattern {
  kind: AnchorKind;
  regex: RegExp;
  isChange?: boolean;
}

const ANCHOR_PATTERNS: AnchorPattern[] = [
  // Clear commands (handled explicitly before result="clear")
  {
    kind: 'clear_cmd',
    regex: /\bclear\s+(?:the\s+)?(vehicle\s*(?:number|no\.?|plate)|number\s*plate|plate|vehicle\s+type|movement|direction|source|origin|destination|dest|result|driver(?:'s)?\s+name|driver(?:'s)?\s+phone|driving\s+licen[cs]e(?:\s*(?:number|no\.?))?|licen[cs]e(?:\s*(?:number|no\.?))?|phone|mobile|contact|passenger\s+count|total\s+passengers|passengers|purpose|remarks|notes?|documents?|cash\s+amount|cash\s+(?:and|&)\s+goods|goods\s+value|goods\s+type|quantity|qty|owner(?:'s)?\s+name|owner|proof(?:\s+status)?|reason|case\s*(?:number|no\.?|#))\b/gi,
  },
  // Passenger indexed anchors (specific before generic)
  {
    kind: 'passenger_id_number',
    regex: new RegExp(`\\b(?:change|update|set|correct)?\\s*(?:the\\s+)?passenger\\s+${IDX_GROUP}\\s+id\\s*(?:number|no\\.?)(?:\\s+(?:is|to))?\\b`, 'gi'),
  },
  {
    kind: 'passenger_id_type',
    regex: new RegExp(`\\b(?:change|update|set|correct)?\\s*(?:the\\s+)?passenger\\s+${IDX_GROUP}\\s+id\\s+type(?:\\s+(?:is|to))?\\b`, 'gi'),
  },
  {
    kind: 'passenger_name',
    regex: new RegExp(`\\b(?:change|update|set|correct)?\\s*(?:the\\s+)?passenger\\s+${IDX_GROUP}\\s+(?:name(?:\\s+(?:is|to))?|is)\\b`, 'gi'),
  },
  {
    kind: 'passenger_id_number',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:passenger\s+)?id\s*(?:number|no\.?)(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'passenger_id_type',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:passenger\s+)?id\s+type(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'passenger_name',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?passenger\s+name(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'passenger_count',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:passenger\s+count|number\s+of\s+passengers|total\s+passengers|passengers?\s+count)(?:\s+(?:is|to))?\b/gi,
  },
  // Driver phone / licence / name (specific first)
  {
    kind: 'driver_phone',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:driver(?:'s)?\s+(?:phone|mobile|contact)(?:\s*(?:number|no\.?))?|(?:phone|mobile|contact)\s*(?:number|no\.?)?)(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'licence_no',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:driver(?:'s)?\s+licen[cs]e(?:\s*(?:number|no\.?))?|driving\s+licen[cs]e(?:\s*(?:number|no\.?))?|licen[cs]e(?:\s*(?:number|no\.?))?|dl\s*(?:number|no\.?))(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'driver_name',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:driver(?:'s)?\s+name|driver)(?:\s+(?:is|to))?\b/gi,
  },
  // Documents (specific first)
  {
    kind: 'doc_type',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:document|doc)\s+type(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'doc_number',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:document|doc)\s*(?:number|no\.?)(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'doc_expiry',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:(?:document|doc)\s+expiry(?:\s+date)?|expiry(?:\s+date)?|expires?(?:\s+on)?|valid\s+(?:till|until))(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'doc_status',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:document|doc)\s+status(?:\s+(?:is|to))?\b/gi,
  },
  // Cash & goods
  {
    kind: 'cash_amount',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:cash\s+(?:amount|value|found|seized)|amount\s+of\s+cash)(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'goods_value',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:goods\s+value|value\s+of\s+goods|item\s+value|estimated\s+value)(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'goods_type',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:goods\s+type|type\s+of\s+goods|goods|item\s+type)(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'quantity',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:quantity|qty)(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'owner_name',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?owner(?:'s)?(?:\s+name)?(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'proof_status',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?proof(?:\s+status)?(?:\s+(?:is|to))?\b/gi,
  },
  // Seizure / Emergency
  {
    kind: 'reason',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:seizure\s+reason|emergency\s+reason|reason)(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'case_no',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:existing\s+)?case\s*(?:number|no\.?|#)(?:\s+(?:is|to))?\b/gi,
  },
  // Travel notes
  {
    kind: 'purpose',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:travel\s+purpose|purpose\s+of\s+travel|purpose)(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'remarks',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:officer\s+remarks|travel\s+notes|remarks|notes?|observation)(?:\s+(?:is|to))?\b/gi,
  },
  // Top-level fields
  {
    kind: 'vehicle_no',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:vehicle\s*(?:number|no\.?|plate)|registration\s*(?:number|no\.?)|reg\.?\s*(?:number|no\.?)|number\s*plate|plate\s*(?:number|no\.?))(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'vehicle_type',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:vehicle\s+type|type\s+of\s+vehicle)(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'movement',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:movement|direction)(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'source',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:coming\s+from|starting\s+from|departed\s+from|source|origin|from)(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'destination',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:going\s+to|heading\s+to|bound\s+for|travelling\s+to|traveling\s+to|destination|dest)(?:\s+(?:is|to))?\b/gi,
  },
  {
    kind: 'result',
    regex: /\b(?:change|update|set|correct)?\s*(?:the\s+)?(?:inspection\s+result|result|status)(?:\s+(?:is|to))?\b/gi,
  },
];

interface AnchorMatch {
  kind: AnchorKind;
  start: number;
  end: number;
  capture1?: string;
}

const NON_PLATE_STOP_WORDS = new Set([
  'car', 'suv', 'sedan', 'hatchback', 'van', 'jeep', 'bus', 'minibus', 'truck', 'lorry',
  'tipper', 'tractor', 'tempo', 'bike', 'scooter', 'scooty', 'motorcycle', 'motorbike',
  'two', 'wheeler', 'entry', 'entering', 'exit', 'exiting', 'clear', 'cleared', 'emergency',
  'seized', 'seizure', 'hold', 'driver', 'coming', 'going', 'from', 'source', 'destination',
  'reason', 'cash', 'goods', 'liquor', 'document', 'documents', 'aadhaar', 'aadhar', 'phone',
  'mobile', 'licence', 'license', 'passenger', 'passengers', 'purpose', 'remarks', 'notes',
  'case', 'owner', 'proof', 'quantity', 'expiry', 'status', 'valid', 'expired', 'missing',
  'mismatch', 'change', 'update', 'set', 'correct', 'result', 'movement', 'vehicle', 'type',
  'hello', 'testing', 'test', 'other',
]);

function stripFillerWords(raw: string): string {
  return raw
    .replace(/\b(?:um+|uh+|er+|ah+|hmm+|please|kindly|basically|actually)\b/gi, ' ')
    .replace(/\byou\s+know\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanValueEdge(raw: string): string {
  return raw
    .replace(/^[\s,.;:\-–—]+/, '')
    .replace(/[\s,.;:\-–—]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function findAnchors(text: string): AnchorMatch[] {
  const candidates: AnchorMatch[] = [];
  for (const pat of ANCHOR_PATTERNS) {
    pat.regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = pat.regex.exec(text)) !== null) {
      candidates.push({
        kind: pat.kind,
        start: m.index,
        end: m.index + m[0].length,
        capture1: m[1],
      });
      if (m[0].length === 0) break;
    }
  }

  // Sort by earliest start, then longest match (so "driver phone" beats "driver")
  candidates.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));

  const selected: AnchorMatch[] = [];
  let cursor = 0;
  for (const cand of candidates) {
    if (cand.start >= cursor) {
      selected.push(cand);
      cursor = cand.end;
    }
  }
  return selected;
}

function wordToSingleNumber(token: string): number | null {
  const lower = token.toLowerCase();
  if (/^\d+$/.test(lower)) return Number(lower);
  if (lower in SMALL_NUMBERS) return SMALL_NUMBERS[lower];
  if (lower in TENS_NUMBERS) return TENS_NUMBERS[lower];
  return null;
}

function parsePlateTokens(rawSegment: string): { plate: string; consumedChars: number } {
  // Split preserving character positions so leftover enum words (like "Truck Exit Emergency") stay unmatched/parseable
  const tokenRe = /[A-Za-z0-9-]+/g;
  const parts: string[] = [];
  let consumedChars = 0;
  let multiplier = 1;
  let m: RegExpExecArray | null;

  while ((m = tokenRe.exec(rawSegment)) !== null) {
    const rawTok = m[0];
    const tok = rawTok.toLowerCase().replace(/^-+|-+$/g, '');
    if (!tok) continue;

    if (tok === 'double') {
      multiplier = 2;
      consumedChars = m.index + rawTok.length;
      continue;
    }
    if (tok === 'triple') {
      multiplier = 3;
      consumedChars = m.index + rawTok.length;
      continue;
    }

    if (tok in NATO_MAP) {
      parts.push(NATO_MAP[tok].repeat(multiplier));
      multiplier = 1;
      consumedChars = m.index + rawTok.length;
      continue;
    }

    if (tok === 'zero' || tok === 'oh') {
      parts.push('0'.repeat(multiplier));
      multiplier = 1;
      consumedChars = m.index + rawTok.length;
      continue;
    }

    // Stop before known field/enum keywords unless explicitly repeated via double/triple
    if (NON_PLATE_STOP_WORDS.has(tok) && multiplier === 1) {
      break;
    }

    // Spoken digits 1-19 or tens (check compound like "twenty four" -> "24")
    if (tok in SMALL_NUMBERS) {
      parts.push(String(SMALL_NUMBERS[tok]).repeat(multiplier));
      multiplier = 1;
      consumedChars = m.index + rawTok.length;
      continue;
    }
    if (tok in TENS_NUMBERS) {
      const val = TENS_NUMBERS[tok];
      parts.push(String(val).repeat(multiplier));
      multiplier = 1;
      consumedChars = m.index + rawTok.length;
      continue;
    }

    // Raw alphanumeric plate chunk (e.g., "KA", "K", "14", "CD", "5678", "KA14MA4821")
    const stripped = rawTok.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (stripped && (/^[0-9]+$/.test(stripped) || stripped.length <= 4 || /^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{1,4}$/.test(stripped))) {
      parts.push(multiplier > 1 ? stripped.repeat(multiplier) : stripped);
      multiplier = 1;
      consumedChars = m.index + rawTok.length;
      continue;
    }

    break;
  }

  return { plate: parts.join('').toUpperCase(), consumedChars };
}

function isPlateIncomplete(plate: string): boolean {
  if (!VALID_PLATE_RE.test(plate)) return true;
  if (!STANDARD_INDIAN_PLATE_RE.test(plate)) return true;
  const prefix = plate.slice(0, 2);
  if (!INDIAN_STATE_CODES.has(prefix)) return true;
  return false;
}

export function parseIndianAmount(raw: string): number | null {
  const cleaned = raw
    .toLowerCase()
    .replace(/₹|\brs\.?\b|\binr\b|\brupees?\b|\bonly\b/g, ' ')
    .replace(/(\d),(\d)/g, '$1$2')
    .replace(/(\d),(\d)/g, '$1$2') // second pass for Indian grouping like 2,50,000
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return null;

  const tokens = cleaned.split(' ');
  let total = 0;
  let current = 0;
  let matchedAny = false;

  for (const tok of tokens) {
    if (/^\d+(?:\.\d+)?$/.test(tok)) {
      current += Number(tok);
      matchedAny = true;
    } else if (/^(\d+(?:\.\d+)?)k$/.test(tok)) {
      const n = Number(tok.slice(0, -1));
      total += (current + n) * 1000;
      current = 0;
      matchedAny = true;
    } else if (tok in SMALL_NUMBERS && tok !== 'oh') {
      current += SMALL_NUMBERS[tok];
      matchedAny = true;
    } else if (tok in TENS_NUMBERS) {
      current += TENS_NUMBERS[tok];
      matchedAny = true;
    } else if (tok === 'hundred') {
      current = (current === 0 ? 1 : current) * 100;
      matchedAny = true;
    } else if (tok === 'thousand' || tok === 'k') {
      total += (current === 0 ? 1 : current) * 1000;
      current = 0;
      matchedAny = true;
    } else if (tok === 'lakh' || tok === 'lakhs' || tok === 'lac' || tok === 'lacs') {
      total += (current === 0 ? 1 : current) * 100000;
      current = 0;
      matchedAny = true;
    } else if (tok === 'crore' || tok === 'crores' || tok === 'cr') {
      total += (current === 0 ? 1 : current) * 10000000;
      current = 0;
      matchedAny = true;
    } else if (matchedAny) {
      break;
    }
  }

  if (!matchedAny) return null;
  const amount = Math.round(total + current);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

function parseSpokenInteger(raw: string): number | null {
  const amt = parseIndianAmount(raw);
  if (amt === null) return null;
  return Number.isInteger(amt) ? amt : Math.round(amt);
}

function parseDateValue(raw: string): string | null {
  const trimmed = cleanValueEdge(raw);
  const iso = trimmed.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const dmy = trimmed.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    return `${dmy[3]}-${month}-${day}`;
  }

  const dMonthY = trimmed.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)\s+(\d{4})\b/i);
  if (dMonthY && MONTHS[dMonthY[2].toLowerCase()]) {
    return `${dMonthY[3]}-${MONTHS[dMonthY[2].toLowerCase()]}-${dMonthY[1].padStart(2, '0')}`;
  }

  const monthDY = trimmed.match(/\b([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i);
  if (monthDY && MONTHS[monthDY[1].toLowerCase()]) {
    return `${monthDY[3]}-${MONTHS[monthDY[1].toLowerCase()]}-${monthDY[2].padStart(2, '0')}`;
  }

  return null;
}

function parsePhoneDigits(raw: string): string | null {
  const parts: string[] = [];
  let multiplier = 1;
  for (const tok of raw.split(/[\s,.-]+/)) {
    const lower = tok.toLowerCase();
    if (!lower) continue;
    if (lower === 'double') {
      multiplier = 2;
      continue;
    }
    if (lower === 'triple') {
      multiplier = 3;
      continue;
    }
    if (/^\d+$/.test(lower)) {
      parts.push(lower.repeat(multiplier));
      multiplier = 1;
      continue;
    }
    const n = wordToSingleNumber(lower);
    if (n !== null && n >= 0 && n <= 9) {
      parts.push(String(n).repeat(multiplier));
      multiplier = 1;
      continue;
    }
    if (parts.length > 0) break;
  }
  const digits = parts.join('').replace(/\D/g, '');
  return digits.length >= 7 ? digits : null;
}

function parseSpokenCode(raw: string): string {
  const trimmed = cleanValueEdge(raw);
  // Preserve already compact IDs / licences like "KA14 20220012345" or "1234 5678 9012"
  const tokens = trimmed.split(/[\s,]+/).filter(Boolean);
  const out: string[] = [];
  let multiplier = 1;
  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    if (lower === 'double') {
      multiplier = 2;
      continue;
    }
    if (lower === 'triple') {
      multiplier = 3;
      continue;
    }
    if (lower in NATO_MAP) {
      out.push(NATO_MAP[lower].repeat(multiplier));
      multiplier = 1;
      continue;
    }
    if (lower in SMALL_NUMBERS) {
      out.push(String(SMALL_NUMBERS[lower]).repeat(multiplier));
      multiplier = 1;
      continue;
    }
    out.push(multiplier > 1 ? tok.toUpperCase().repeat(multiplier) : tok.toUpperCase());
    multiplier = 1;
  }
  return out.join('');
}

function matchEnum<T extends string>(raw: string, list: Array<[RegExp, T]>): T | null {
  for (const [re, val] of list) {
    if (re.test(raw)) return val;
  }
  return null;
}

function extractStandaloneEnums(
  fragment: string,
  fields: VoiceParsedFields,
  filledSet: Set<string>,
  unmatchedParts: string[]
): void {
  let remaining = cleanValueEdge(fragment);
  if (!remaining) return;

  // Check for vehicle plate without "vehicle number" keyword (state code or 2-word NATO state code + digits)
  if (!fields.vehicle_no) {
    const tokenRe = /[A-Za-z0-9-]+/g;
    const tokens: Array<{ raw: string; lower: string; start: number; end: number }> = [];
    let tm: RegExpExecArray | null;
    while ((tm = tokenRe.exec(remaining)) !== null) {
      tokens.push({
        raw: tm[0],
        lower: tm[0].toLowerCase().replace(/^-+|-+$/g, ''),
        start: tm.index,
        end: tm.index + tm[0].length,
      });
    }

    const isDigitLike = (tok: string) =>
      /^\d/.test(tok) ||
      tok === 'double' ||
      tok === 'triple' ||
      tok in SMALL_NUMBERS ||
      tok in TENS_NUMBERS;

    for (let i = 0; i < tokens.length; i += 1) {
      const t = tokens[i];
      let matchedStart: number | null = null;
      const next = tokens[i + 1];
      const next2 = tokens[i + 2];

      if (
        t.raw.length === 2 &&
        INDIAN_STATE_CODES.has(t.raw.toUpperCase()) &&
        next &&
        isDigitLike(next.lower)
      ) {
        matchedStart = t.start;
      } else if (
        t.lower in NATO_MAP &&
        next &&
        next.lower in NATO_MAP &&
        INDIAN_STATE_CODES.has(`${NATO_MAP[t.lower]}${NATO_MAP[next.lower]}`) &&
        next2 &&
        isDigitLike(next2.lower)
      ) {
        matchedStart = t.start;
      }

      if (matchedStart !== null) {
        const sub = remaining.slice(matchedStart);
        const { plate, consumedChars } = parsePlateTokens(sub);
        if (plate.length >= 4 && /\d/.test(plate)) {
          fields.vehicle_no = plate;
          filledSet.add('vehicle_no');
          const before = remaining.slice(0, matchedStart);
          const after = sub.slice(consumedChars);
          remaining = cleanValueEdge(`${before} ${after}`);
          break;
        }
      }
    }
  }

  // Extract standalone vehicle type, movement, result keywords
  for (const [re, val] of VEHICLE_TYPE_SYNONYMS) {
    if (re.test(remaining)) {
      fields.vehicle_type = val;
      filledSet.add('vehicle_type');
      remaining = remaining.replace(re, ' ');
    }
  }
  for (const [re, val] of MOVEMENT_SYNONYMS) {
    if (re.test(remaining)) {
      fields.movement = val;
      filledSet.add('movement');
      remaining = remaining.replace(re, ' ');
    }
  }
  for (const [re, val] of RESULT_SYNONYMS) {
    if (re.test(remaining)) {
      fields.result = val;
      filledSet.add('result');
      remaining = remaining.replace(re, ' ');
    }
  }

  const leftover = cleanValueEdge(remaining);
  if (leftover) {
    unmatchedParts.push(leftover);
  }
}

export function parseInspection(rawTranscript: string): VoiceParseResult {
  const cleaned = stripFillerWords(rawTranscript);
  const fields: VoiceParsedFields = {};
  const filledSet = new Set<string>();
  const clearedSet = new Set<string>();
  const accordions = new Set<VoiceAccordionKey>();
  const unmatchedParts: string[] = [];
  const warnings: string[] = [];
  let hasIdNumber = false;
  let incompletePlate = false;

  if (!cleaned) {
    return {
      fields,
      filled: [],
      cleared: [],
      accordions: [],
      unmatched: [],
      warnings: [],
      has_id_number: false,
      incomplete_plate: false,
    };
  }

  const anchors = findAnchors(cleaned);

  if (anchors.length === 0) {
    extractStandaloneEnums(cleaned, fields, filledSet, unmatchedParts);
  } else {
    // Handle text before the first anchor
    const leading = cleaned.slice(0, anchors[0].start);
    if (cleanValueEdge(leading)) {
      extractStandaloneEnums(leading, fields, filledSet, unmatchedParts);
    }

    const ensurePassenger = (idx: number): Passenger => {
      if (!fields.passengers) fields.passengers = [];
      while (fields.passengers.length <= idx) {
        fields.passengers.push({});
      }
      return fields.passengers[idx];
    };

    const ensureDocument = (): DocumentRow => {
      if (!fields.documents) fields.documents = [{ doc_type: 'rc', doc_status: 'valid' }];
      return fields.documents[fields.documents.length - 1];
    };

    const ensureCashGoods = (): CashGoods => {
      if (!fields.cash_goods) fields.cash_goods = [{}];
      return fields.cash_goods[fields.cash_goods.length - 1];
    };

    let lastPassengerIdx = 0;

    for (let i = 0; i < anchors.length; i += 1) {
      const anchor = anchors[i];
      const nextStart = i + 1 < anchors.length ? anchors[i + 1].start : cleaned.length;
      const rawSeg = cleaned.slice(anchor.end, nextStart);
      const seg = cleanValueEdge(rawSeg);

      if (anchor.kind === 'clear_cmd') {
        const targetRaw = (anchor.capture1 ?? '').trim();
        let targetKey: string | null = null;
        for (const [re, key] of CLEAR_TARGET_MAP) {
          if (re.test(targetRaw)) {
            targetKey = key;
            break;
          }
        }
        if (targetKey) {
          clearedSet.add(targetKey);
          filledSet.delete(targetKey);
          if (targetKey === 'vehicle_no') delete fields.vehicle_no;
          else if (targetKey === 'vehicle_type') delete fields.vehicle_type;
          else if (targetKey === 'movement') delete fields.movement;
          else if (targetKey === 'source') delete fields.source;
          else if (targetKey === 'destination') delete fields.destination;
          else if (targetKey === 'result') delete fields.result;
          else if (targetKey === 'driver_name') delete fields.driver_name;
          else if (targetKey === 'driver_phone') delete fields.driver_phone;
          else if (targetKey === 'licence_no') delete fields.licence_no;
          else if (targetKey === 'passenger_count') delete fields.passenger_count;
          else if (targetKey === 'passengers') delete fields.passengers;
          else if (targetKey === 'purpose') delete fields.purpose;
          else if (targetKey === 'remarks') delete fields.remarks;
          else if (targetKey === 'documents') delete fields.documents;
          else if (targetKey === 'cash_goods') delete fields.cash_goods;
          else if (targetKey === 'reason') delete fields.reason;
          else if (targetKey === 'case_no') delete fields.case_no;
          else if (targetKey === 'cash_amount' && fields.cash_goods?.[0]) {
            delete fields.cash_goods[0].cash_amount;
          } else if (targetKey === 'goods_value' && fields.cash_goods?.[0]) {
            delete fields.cash_goods[0].goods_value;
          } else if (targetKey === 'goods_type' && fields.cash_goods?.[0]) {
            delete fields.cash_goods[0].goods_type;
          } else if (targetKey === 'quantity' && fields.cash_goods?.[0]) {
            delete fields.cash_goods[0].quantity;
          } else if (targetKey === 'owner_name' && fields.cash_goods?.[0]) {
            delete fields.cash_goods[0].owner_name;
          } else if (targetKey === 'proof_status' && fields.cash_goods?.[0]) {
            delete fields.cash_goods[0].proof_status;
          }
        }
        if (seg) extractStandaloneEnums(seg, fields, filledSet, unmatchedParts);
        continue;
      }

      if (!seg) continue;

      switch (anchor.kind) {
        case 'vehicle_no': {
          const { plate, consumedChars } = parsePlateTokens(rawSeg);
          if (plate) {
            fields.vehicle_no = plate;
            clearedSet.delete('vehicle_no');
            filledSet.add('vehicle_no');
            const leftover = rawSeg.slice(consumedChars);
            if (cleanValueEdge(leftover)) {
              extractStandaloneEnums(leftover, fields, filledSet, unmatchedParts);
            }
          } else {
            extractStandaloneEnums(seg, fields, filledSet, unmatchedParts);
          }
          break;
        }
        case 'vehicle_type': {
          const vt = matchEnum(seg, VEHICLE_TYPE_SYNONYMS) ?? (/\bother\b/i.test(seg) ? 'other' : null);
          if (vt) {
            fields.vehicle_type = vt;
            clearedSet.delete('vehicle_type');
            filledSet.add('vehicle_type');
          } else {
            unmatchedParts.push(seg);
          }
          break;
        }
        case 'movement': {
          const mv = matchEnum(seg, MOVEMENT_SYNONYMS);
          if (mv) {
            fields.movement = mv;
            clearedSet.delete('movement');
            filledSet.add('movement');
          } else {
            unmatchedParts.push(seg);
          }
          break;
        }
        case 'source': {
          fields.source = seg;
          clearedSet.delete('source');
          filledSet.add('source');
          break;
        }
        case 'destination': {
          fields.destination = seg;
          clearedSet.delete('destination');
          filledSet.add('destination');
          break;
        }
        case 'result': {
          const resVal = matchEnum(seg, RESULT_SYNONYMS);
          if (resVal) {
            fields.result = resVal;
            clearedSet.delete('result');
            filledSet.add('result');
          } else {
            unmatchedParts.push(seg);
          }
          break;
        }
        case 'driver_name': {
          fields.driver_name = seg;
          clearedSet.delete('driver_name');
          filledSet.add('driver_name');
          accordions.add('driver');
          break;
        }
        case 'driver_phone': {
          const phone = parsePhoneDigits(seg);
          if (phone) {
            fields.driver_phone = phone;
            clearedSet.delete('driver_phone');
            filledSet.add('driver_phone');
            accordions.add('driver');
          } else {
            unmatchedParts.push(seg);
          }
          break;
        }
        case 'licence_no': {
          const lic = parseSpokenCode(seg);
          if (lic) {
            fields.licence_no = lic;
            clearedSet.delete('licence_no');
            filledSet.add('licence_no');
            hasIdNumber = true;
            accordions.add('driver');
          } else {
            unmatchedParts.push(seg);
          }
          break;
        }
        case 'passenger_count': {
          const count = parseSpokenInteger(seg);
          if (count !== null && count >= 0 && count <= 200) {
            fields.passenger_count = count;
            clearedSet.delete('passenger_count');
            filledSet.add('passenger_count');
            accordions.add('driver');
          } else {
            unmatchedParts.push(seg);
          }
          break;
        }
        case 'passenger_name': {
          const idxWord = anchor.capture1?.toLowerCase();
          const idx = idxWord && idxWord in ORDINAL_INDEX ? ORDINAL_INDEX[idxWord] - 1 : 0;
          lastPassengerIdx = idx;
          ensurePassenger(idx).passenger_name = seg;
          clearedSet.delete('passengers');
          filledSet.add('passengers');
          accordions.add('driver');
          break;
        }
        case 'passenger_id_type': {
          const idxWord = anchor.capture1?.toLowerCase();
          const idx =
            idxWord && idxWord in ORDINAL_INDEX ? ORDINAL_INDEX[idxWord] - 1 : lastPassengerIdx;
          lastPassengerIdx = idx;
          ensurePassenger(idx).id_type = seg;
          clearedSet.delete('passengers');
          filledSet.add('passengers');
          accordions.add('driver');
          break;
        }
        case 'passenger_id_number': {
          const idxWord = anchor.capture1?.toLowerCase();
          const idx =
            idxWord && idxWord in ORDINAL_INDEX ? ORDINAL_INDEX[idxWord] - 1 : lastPassengerIdx;
          lastPassengerIdx = idx;
          const idNum = parseSpokenCode(seg);
          if (idNum) {
            ensurePassenger(idx).id_number = idNum;
            clearedSet.delete('passengers');
            filledSet.add('passengers');
            hasIdNumber = true;
            accordions.add('driver');
          }
          break;
        }
        case 'purpose': {
          fields.purpose = seg;
          clearedSet.delete('purpose');
          filledSet.add('purpose');
          accordions.add('travel');
          break;
        }
        case 'remarks': {
          fields.remarks = seg;
          clearedSet.delete('remarks');
          filledSet.add('remarks');
          accordions.add('travel');
          break;
        }
        case 'doc_type': {
          const dt = matchEnum(seg, DOC_TYPE_SYNONYMS);
          if (dt) {
            if (!fields.documents) {
              fields.documents = [{ doc_type: dt, doc_status: 'valid' }];
            } else {
              fields.documents.push({ doc_type: dt, doc_status: 'valid' });
            }
            clearedSet.delete('documents');
            filledSet.add('documents');
            accordions.add('documents');
          } else {
            unmatchedParts.push(seg);
          }
          break;
        }
        case 'doc_number': {
          const num = parseSpokenCode(seg);
          if (num) {
            ensureDocument().doc_number = num;
            clearedSet.delete('documents');
            filledSet.add('documents');
            hasIdNumber = true;
            accordions.add('documents');
          }
          break;
        }
        case 'doc_expiry': {
          const iso = parseDateValue(seg);
          if (iso) {
            ensureDocument().expiry_date = iso;
            clearedSet.delete('documents');
            filledSet.add('documents');
            accordions.add('documents');
          } else {
            unmatchedParts.push(seg);
          }
          break;
        }
        case 'doc_status': {
          const ds = matchEnum(seg, DOC_STATUS_SYNONYMS);
          if (ds) {
            ensureDocument().doc_status = ds;
            clearedSet.delete('documents');
            filledSet.add('documents');
            accordions.add('documents');
          } else {
            unmatchedParts.push(seg);
          }
          break;
        }
        case 'cash_amount': {
          const amt = parseIndianAmount(seg);
          if (amt !== null) {
            ensureCashGoods().cash_amount = amt;
            clearedSet.delete('cash_amount');
            clearedSet.delete('cash_goods');
            filledSet.add('cash_amount');
            accordions.add('cash_goods');
          } else {
            unmatchedParts.push(seg);
          }
          break;
        }
        case 'goods_value': {
          const val = parseIndianAmount(seg);
          if (val !== null) {
            ensureCashGoods().goods_value = val;
            clearedSet.delete('goods_value');
            clearedSet.delete('cash_goods');
            filledSet.add('goods_value');
            accordions.add('cash_goods');
          } else {
            unmatchedParts.push(seg);
          }
          break;
        }
        case 'goods_type': {
          ensureCashGoods().goods_type = seg;
          clearedSet.delete('goods_type');
          clearedSet.delete('cash_goods');
          filledSet.add('goods_type');
          accordions.add('cash_goods');
          break;
        }
        case 'quantity': {
          ensureCashGoods().quantity = seg;
          clearedSet.delete('quantity');
          clearedSet.delete('cash_goods');
          filledSet.add('quantity');
          accordions.add('cash_goods');
          break;
        }
        case 'owner_name': {
          ensureCashGoods().owner_name = seg;
          clearedSet.delete('owner_name');
          clearedSet.delete('cash_goods');
          filledSet.add('owner_name');
          accordions.add('cash_goods');
          break;
        }
        case 'proof_status': {
          if (/\bnot[\s-]?shown\b/i.test(seg)) {
            ensureCashGoods().proof_status = 'not_shown';
            clearedSet.delete('proof_status');
            filledSet.add('proof_status');
            accordions.add('cash_goods');
          } else if (/\bshown\b/i.test(seg)) {
            ensureCashGoods().proof_status = 'shown';
            clearedSet.delete('proof_status');
            filledSet.add('proof_status');
            accordions.add('cash_goods');
          } else {
            unmatchedParts.push(seg);
          }
          break;
        }
        case 'reason': {
          const r = matchEnum(seg, REASON_SYNONYMS);
          if (r) {
            fields.reason = r;
            clearedSet.delete('reason');
            filledSet.add('reason');
            accordions.add('seizure');
            // Allow trailing enum words after reason (e.g., "reason cash seized")
            const matchedRe = REASON_SYNONYMS.find(([, val]) => val === r)?.[0];
            if (matchedRe) {
              const tail = cleanValueEdge(seg.replace(matchedRe, ' '));
              if (tail) extractStandaloneEnums(tail, fields, filledSet, unmatchedParts);
            }
          } else {
            unmatchedParts.push(seg);
          }
          break;
        }
        case 'case_no': {
          const num = parseSpokenInteger(seg);
          if (num !== null && num > 0) {
            fields.case_no = num;
            clearedSet.delete('case_no');
            filledSet.add('case_no');
            accordions.add('seizure');
          } else {
            unmatchedParts.push(seg);
          }
          break;
        }
      }
    }
  }

  // Incomplete plate warning (fill what was heard, never guess)
  if (fields.vehicle_no && isPlateIncomplete(fields.vehicle_no)) {
    incompletePlate = true;
    warnings.push(
      `Vehicle plate "${fields.vehicle_no}" looks incomplete or non-standard — please verify before saving.`
    );
  }

  // ID number confirmation warning
  if (hasIdNumber) {
    warnings.push('Verify ID: confirm filled licence, document, or passenger ID number manually.');
  }

  return {
    fields,
    filled: Array.from(filledSet),
    cleared: Array.from(clearedSet),
    accordions: Array.from(accordions),
    unmatched: unmatchedParts,
    warnings,
    has_id_number: hasIdNumber,
    incomplete_plate: incompletePlate,
  };
}
