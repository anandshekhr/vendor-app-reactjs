/** Shapes of /api/v2/vendors/barcodes/ (api-services apps/barcodes/vendor_api.py). Barcode values are strings. */

export type BarcodeFormat = 'EAN13' | 'EAN8' | 'UPC' | 'UPCE' | 'CODE128' | 'CODE39';

export const BARCODE_FORMATS: { value: BarcodeFormat; label: string }[] = [
  { value: 'EAN13', label: 'EAN-13' },
  { value: 'EAN8', label: 'EAN-8' },
  { value: 'UPC', label: 'UPC-A' },
  { value: 'UPCE', label: 'UPC-E' },
  { value: 'CODE128', label: 'Code 128' },
  { value: 'CODE39', label: 'Code 39' },
];

export interface BarcodeCode {
  id: number;
  value: string;
  format: BarcodeFormat | string;
  format_label: string;
  kind: 'manufacturer' | 'vendor';
  is_primary: boolean;
  /** Shop barcodes only. */
  source?: 'generated' | 'assigned' | 'legacy';
  created_at?: string;
}

export interface BarcodeProduct {
  id: number;
  name: string;
  sku: string;
  image: string | null;
  variant: string;
  unit: string;
  stock: number;
  mrp: string;
  price: string;
  final_price: string;
  is_active: boolean;
  brand: string;
  category: string;
  master_product_id: number | null;
  manufacturer_barcodes: BarcodeCode[];
  vendor_barcodes: BarcodeCode[];
  preference: 'manufacturer' | 'vendor';
  print_barcode: BarcodeCode | null;
  lookup_barcode: string | null;
  has_generated: boolean;
  conflict: boolean;
  inactive_vendor_barcodes?: (BarcodeCode & { deactivated_at: string })[];
}

export interface BarcodeSummary {
  total_products: number;
  with_manufacturer_barcode: number;
  with_vendor_barcode: number;
  without_barcode: number;
  labels_generated: number;
  labels_printed: number;
  conflicts: number;
  auto_generate: boolean;
  formats: { value: BarcodeFormat; label: string }[];
  internal_prefix: string;
}

export interface BarcodeValidation {
  valid: boolean;
  value: string;
  format: string | null;
  format_label: string | null;
  error: string | null;
  conflict: { product_id: number; product_name: string; sku: string; message: string } | null;
}

export interface BarcodeLookup {
  id: number;
  name: string;
  sku: string;
  image: string | null;
  mrp: string;
  price: string;
  final_price: string;
  stock: number;
  tax_percentage: string | null;
  unit: string;
  variant: string;
  matched_by: 'manufacturer' | 'vendor';
  barcode: string;
}

export interface BarcodeJob {
  id: number;
  kind: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  total: number;
  processed: number;
  succeeded: number;
  failed: number;
  skipped: number;
  errors: { row: number | null; value?: string; error: string }[];
  created_at: string;
  finished_at: string | null;
}

export type LabelField =
  | 'shop_name'
  | 'shop_logo'
  | 'product_name'
  | 'brand'
  | 'sku'
  | 'variant'
  | 'size'
  | 'mrp'
  | 'price'
  | 'barcode_text'
  | 'mfg_date'
  | 'expiry_date'
  | 'batch'
  | 'custom_text';

export type PaperKey = 'A3' | 'A4' | 'A5' | 'A6' | 'LETTER' | 'THERMAL58' | 'THERMAL80' | 'ROLL' | 'CUSTOM';

/** Print setup, in millimetres. Matches labels.DEFAULT_CONFIG on the server. */
export interface LabelConfig {
  paper: PaperKey;
  paper_width_mm: number;
  paper_height_mm: number;
  orientation: 'portrait' | 'landscape';
  label_width_mm: number;
  label_height_mm: number;
  margin_top_mm: number;
  margin_bottom_mm: number;
  margin_left_mm: number;
  margin_right_mm: number;
  gap_x_mm: number;
  gap_y_mm: number;
  /** 0 = as many as fit. */
  columns: number;
  rows: number;
  /** 0 = fill the space left under the text. */
  barcode_height_mm: number;
  font_size: number;
  border: boolean;
  cut_guides: boolean;
  /** 0 = automatic (PDF at full resolution); 203 / 300 snap bars to the printer's dots. */
  dpi: 0 | 203 | 300;
  template: string;
  fields: LabelField[] | null;
  custom_text: string;
  mfg_date: string;
  expiry_date: string;
  batch: string;
  /** Labels already used on the first sheet (0 = start at the top-left). */
  start_position: number;
}

export interface LabelItem {
  product_id: number;
  quantity: number;
  /** auto = the product's print preference; or a specific barcode id. */
  barcode?: 'auto' | 'manufacturer' | 'vendor' | string;
}

export interface LabelSlot {
  index: number;
  x_mm: number;
  y_mm: number;
  w_mm: number;
  h_mm: number;
}

export interface LabelLayout {
  page_width_mm: number;
  page_height_mm: number;
  paper: string;
  label_size: string;
  roll: boolean;
  columns: number;
  rows: number;
  capacity: number;
  slots: LabelSlot[];
  start_position: number;
  total_labels: number;
  pages: number;
  sheets: number;
  remaining_on_last_page: number;
  next_position: number;
  sheet_signature: string;
  module_mm: number;
  bar_height_mm: number;
  warnings: string[];
}

export interface SystemTemplate {
  id: string;
  key: string;
  name: string;
  system: true;
  config: Pick<LabelConfig, 'template' | 'fields' | 'font_size'>;
}

export interface SavedTemplate {
  id: number;
  name: string;
  config: Partial<LabelConfig>;
  system: false;
  updated_at: string;
}

export interface LabelTemplates {
  system: SystemTemplate[];
  templates: SavedTemplate[];
  fields: LabelField[];
  papers: { value: PaperKey; label: string; width_mm: number | null; height_mm: number | null }[];
  label_sizes: { width_mm: number; height_mm: number }[];
  defaults: LabelConfig;
}

export interface BarcodeSettings {
  auto_generate: boolean;
  default_config: Partial<LabelConfig>;
  sheet_signature: string;
  next_position: number;
  updated_at: string;
}

export interface PrintHistoryRow {
  id: number;
  status: 'generated' | 'printed';
  output: string;
  template_name: string;
  paper: string;
  label_size: string;
  total_labels: number;
  pages: number;
  start_position: number;
  created_at: string;
  confirmed_at: string | null;
  created_by: string | null;
  products: number;
  first_product: string;
  first_barcode: string;
}

export interface PrintHistoryDetail extends PrintHistoryRow {
  items: { product_id: number | null; product_name: string; barcode: string; barcode_format: string; quantity: number }[];
  config: Partial<LabelConfig> & { items?: LabelItem[] };
}
