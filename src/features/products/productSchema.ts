import { z } from 'zod';

const money = z
  .string()
  .trim()
  .min(1, 'Required')
  .refine((v) => /^\d+(\.\d{1,2})?$/.test(v), 'Enter an amount like 120 or 99.50');

const wholeNumber = z
  .string()
  .trim()
  .refine((v) => /^\d+$/.test(v), 'Enter a whole number (0 or more)');

export const BARCODE_TYPES = ['EAN13', 'EAN8', 'UPC', 'UPCE', 'CODE128', 'CODE39', 'QR', 'OTHER'] as const;
export const PRODUCT_TYPES = [
  { value: 'PRODUCT', label: 'Physical product' },
  { value: 'SERVICE', label: 'Service' },
  { value: 'DIGITAL', label: 'Digital product' },
] as const;

/** Blank, or a number of 0 or more (decimals allowed). */
const optionalAmount = z
  .string()
  .trim()
  .refine((v) => v === '' || /^\d+(\.\d+)?$/.test(v), 'Enter a number of 0 or more')
  .optional();
const optionalWhole = z
  .string()
  .trim()
  .refine((v) => v === '' || /^\d+$/.test(v), 'Enter a whole number')
  .optional();
const text = (max: number) => z.string().trim().max(max, `At most ${max} characters`).optional();

export const productSchema = z
  .object({
    name: z.string().trim().min(2, 'Name is too short').max(255),
    category: z.string().optional(),
    unit: z.string().optional(),
    description: z.string().max(5000).optional(),
    price: money,
    mrp: money,
    /** Only sent on create — stock changes after that go through stock operations. */
    initialStock: wholeNumber,
    low_stock_threshold: wholeNumber,
    is_active: z.boolean(),
    discount_type: z.enum(['', 'percentage', 'fixed']),
    discount_value: z.string().trim().optional(),
    discount_start: z.string().optional(),
    discount_end: z.string().optional(),
    barcode: z
      .string()
      .trim()
      .max(100)
      .refine((v) => v === '' || /^[A-Za-z0-9\-_.:/]{3,100}$/.test(v), 'Barcode may contain letters, digits and - _ . : /')
      .optional(),
    barcode_type: z.enum(BARCODE_TYPES),
    // Same details as the admin's master-catalogue form.
    product_type: z.enum(['PRODUCT', 'SERVICE', 'DIGITAL']),
    short_description: text(500),
    brand_name: text(255),
    manufacturer_name: text(255),
    marketed_by: text(255),
    country_of_origin: text(100),
    fssai_license_no: text(100),
    expiry_date: z.string().optional(),
    pack_count: z
      .string()
      .trim()
      .refine((v) => /^\d+$/.test(v) && Number(v) >= 1, 'At least 1 item'),
    net_quantity: optionalAmount,
    net_unit: z.string().optional(),
    tax_percentage: optionalAmount.refine((v) => !v || Number(v) <= 100, 'GST cannot be more than 100%'),
    price_includes_gst: z.boolean(),
    weight: optionalAmount,
    length: optionalAmount,
    width: optionalAmount,
    height: optionalAmount,
    service_duration_minutes: optionalWhole,
    service_location_required: z.boolean(),
    is_returnable: z.boolean(),
    is_refundable: z.boolean(),
    seo_title: text(255),
    seo_description: text(5000),
    seo_keywords: text(500),
  })
  .superRefine((v, ctx) => {
    const price = Number(v.price);
    const mrp = Number(v.mrp);
    if (Number.isFinite(price) && Number.isFinite(mrp) && mrp < price) {
      ctx.addIssue({ code: 'custom', path: ['mrp'], message: 'MRP cannot be lower than the selling price' });
    }
    if (v.discount_type) {
      const d = Number(v.discount_value);
      if (!v.discount_value || !Number.isFinite(d) || d <= 0) {
        ctx.addIssue({ code: 'custom', path: ['discount_value'], message: 'Enter a discount greater than 0' });
      } else if (v.discount_type === 'percentage' && d > 100) {
        ctx.addIssue({ code: 'custom', path: ['discount_value'], message: 'Percentage cannot exceed 100' });
      } else if (v.discount_type === 'fixed' && d >= price) {
        ctx.addIssue({ code: 'custom', path: ['discount_value'], message: 'Fixed discount must be less than the price' });
      }
    }
    if (v.discount_start && v.discount_end && v.discount_end < v.discount_start) {
      ctx.addIssue({ code: 'custom', path: ['discount_end'], message: 'End date must be after the start date' });
    }
  });

export type ProductFormValues = z.infer<typeof productSchema>;

export const emptyProduct: ProductFormValues = {
  name: '',
  category: '',
  unit: '',
  description: '',
  price: '',
  mrp: '',
  initialStock: '0',
  low_stock_threshold: '5',
  is_active: true,
  discount_type: '',
  discount_value: '',
  discount_start: '',
  discount_end: '',
  barcode: '',
  barcode_type: 'EAN13',
  product_type: 'PRODUCT',
  short_description: '',
  brand_name: '',
  manufacturer_name: '',
  marketed_by: '',
  country_of_origin: '',
  fssai_license_no: '',
  expiry_date: '',
  pack_count: '1',
  net_quantity: '',
  net_unit: '',
  tax_percentage: '',
  price_includes_gst: true,
  weight: '',
  length: '',
  width: '',
  height: '',
  service_duration_minutes: '',
  service_location_required: false,
  is_returnable: false,
  is_refundable: false,
  seo_title: '',
  seo_description: '',
  seo_keywords: '',
};

const orNull = (v: string | undefined) => (v && v.trim() ? v.trim() : null);

/** Builds the write payload. `includeStock` is true only on create so editing never overwrites live stock. */
export function toProductPayload(v: ProductFormValues, includeStock: boolean): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    name: v.name.trim(),
    category: v.category ? Number(v.category) : null,
    unit: v.unit ? Number(v.unit) : null,
    description: v.description ?? '',
    price: v.price,
    mrp: v.mrp,
    low_stock_threshold: Number(v.low_stock_threshold),
    is_active: v.is_active,
    product_type: v.product_type,
    short_description: orNull(v.short_description),
    brand_name: orNull(v.brand_name),
    manufacturer_name: orNull(v.manufacturer_name),
    marketed_by: orNull(v.marketed_by),
    country_of_origin: orNull(v.country_of_origin),
    fssai_license_no: orNull(v.fssai_license_no),
    expiry_date: orNull(v.expiry_date),
    pack_count: Number(v.pack_count),
    net_quantity: orNull(v.net_quantity),
    net_unit: v.net_unit ? Number(v.net_unit) : null,
    tax_percentage: orNull(v.tax_percentage),
    price_includes_gst: v.price_includes_gst,
    weight: orNull(v.weight),
    length: orNull(v.length),
    width: orNull(v.width),
    height: orNull(v.height),
    service_duration_minutes: v.product_type === 'SERVICE' && v.service_duration_minutes ? Number(v.service_duration_minutes) : null,
    service_location_required: v.product_type === 'SERVICE' && v.service_location_required,
    is_returnable: v.is_returnable,
    is_refundable: v.is_refundable,
    seo_title: orNull(v.seo_title),
    seo_description: orNull(v.seo_description),
    seo_keywords: orNull(v.seo_keywords),
    discount_type: v.discount_type || null,
    discount_value: v.discount_type ? v.discount_value : null,
    discount_start: v.discount_type && v.discount_start ? v.discount_start : null,
    discount_end: v.discount_type && v.discount_end ? v.discount_end : null,
  };
  if (includeStock) payload.stock = Number(v.initialStock);
  return payload;
}

/** Largest photo the form accepts; the server turns it into WebP under 250 KB. */
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

export function toFormData(
  payload: Record<string, unknown>,
  image: File | null,
  options: { removeBackground?: boolean; seoImage?: File | null } = {},
): FormData {
  const fd = new FormData();
  for (const [k, value] of Object.entries(payload)) {
    // Multipart can't carry null: blank fields are left out (unchanged on edit).
    if (value === null || value === undefined) continue;
    fd.append(k, typeof value === 'boolean' ? (value ? 'true' : 'false') : String(value));
  }
  if (image) fd.append('image', image);
  if (options.seoImage) fd.append('seo_image', options.seoImage);
  // The API cuts the item out onto a white background in the background (≈1 min).
  if (options.removeBackground) fd.append('remove_background', 'true');
  return fd;
}
