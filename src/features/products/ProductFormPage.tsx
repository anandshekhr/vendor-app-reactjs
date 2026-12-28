import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { CameraScanButton } from '@/features/scanner/CameraScanButton';
import { zodResolver } from '@hookform/resolvers/zod';
import { Boxes, ImagePlus, Trash2 } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Checkbox, ConfirmDialog, Field, Input, Select, Skeleton, Textarea } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { ErrorState } from '@/components/feedback/ErrorState';
import { useToast } from '@/hooks/useToast';
import { isApiError } from '@/services/api/errors';
import { formatCurrency, formatNumber } from '@/utils/format';
import type { BarcodeType, ProductDetail } from '@/types/api';
import {
  useCreateProductMutation,
  useDeleteProductMutation,
  useGetCategoriesQuery,
  useGetProductQuery,
  useGetProductV2Query,
  useGetUnitsQuery,
  useGetBrandsQuery,
  useUpdateProductMutation,
} from './api';
import { unitFitsCategory, unitsForCategory } from './units';
import { BARCODE_TYPES, PRODUCT_TYPES, emptyProduct, MAX_IMAGE_BYTES, productSchema, toProductPayload, type ProductFormValues } from './productSchema';
import { compressImage, formatBytes } from '@/utils/imageCompress';
import { uploadProductImage, type UploadOutcome } from '@/services/upload/productImages';
import { ProductBarcodesPanel } from '@/features/barcodes/ProductBarcodesPanel';
import { useGetBarcodeSettingsQuery } from '@/features/barcodes/api';

function fromProduct(p: ProductDetail, barcode: string | null, barcodeType: string | null): ProductFormValues {
  return {
    name: p.name,
    category: p.category ? String(p.category) : '',
    unit: p.unit ? String(p.unit) : '',
    description: p.description ?? '',
    price: String(p.price),
    mrp: String(p.mrp),
    initialStock: String(p.stock),
    low_stock_threshold: String(p.low_stock_threshold ?? 5),
    is_active: p.is_active,
    discount_type: p.discount_type ?? '',
    discount_value: p.discount_value != null ? String(p.discount_value) : '',
    discount_start: p.discount_start ?? '',
    discount_end: p.discount_end ?? '',
    barcode: barcode ?? '',
    barcode_type: (BARCODE_TYPES as readonly string[]).includes(barcodeType ?? '') ? (barcodeType as BarcodeType) : 'EAN13',
    product_type: p.product_type ?? 'PRODUCT',
    short_description: p.short_description ?? '',
    brand_name: p.brand_name ?? '',
    manufacturer_name: p.manufacturer_name ?? '',
    marketed_by: p.marketed_by ?? '',
    country_of_origin: p.country_of_origin ?? '',
    fssai_license_no: p.fssai_license_no ?? '',
    expiry_date: p.expiry_date ?? '',
    pack_count: String(p.pack_count ?? 1),
    net_quantity: str(p.net_quantity),
    net_unit: p.net_unit ? String(p.net_unit) : '',
    tax_percentage: str(p.tax_percentage),
    price_includes_gst: p.price_includes_gst ?? true,
    weight: str(p.weight),
    length: str(p.length),
    width: str(p.width),
    height: str(p.height),
    service_duration_minutes: str(p.service_duration_minutes),
    service_location_required: Boolean(p.service_location_required),
    is_returnable: Boolean(p.is_returnable),
    is_refundable: Boolean(p.is_refundable),
    seo_title: p.seo_title ?? '',
    seo_description: p.seo_description ?? '',
    seo_keywords: p.seo_keywords ?? '',
  };
}

const str = (v: string | number | null | undefined) => (v === null || v === undefined ? '' : String(Number(v)));

export function ProductFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const productId = Number(id);
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const categories = useGetCategoriesQuery();
  const units = useGetUnitsQuery();
  const brands = useGetBrandsQuery();
  const product = useGetProductQuery(productId, { skip: !isEdit });
  const productV2 = useGetProductV2Query(productId, { skip: !isEdit || !product.data });
  const [create, createState] = useCreateProductMutation();
  const [update, updateState] = useUpdateProductMutation();
  const [remove, removeState] = useDeleteProductMutation();
  // New products: a typed/scanned barcode or "generate" goes with the create, so a bad barcode saves nothing.
  const [generateBarcode, setGenerateBarcode] = useState(false);
  const barcodeSettings = useGetBarcodeSettingsQuery(undefined, { skip: isEdit });
  const [image, setImage] = useState<File | null>(null);
  const [seoImage, setSeoImage] = useState<File | null>(null);
  const [removeBackground, setRemoveBackground] = useState(false);
  // Photos are shrunk on the device (≈100–250 KB) before upload so they go up on a slow connection.
  const [imageNote, setImageNote] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: { ...emptyProduct, barcode: search.get('barcode') ?? '' },
  });
  const { register, handleSubmit, formState, reset, watch, setError, setValue, getValues } = form;
  const errors = formState.errors;

  useEffect(() => {
    if (product.data) reset(fromProduct(product.data, productV2.data?.barcode ?? null, productV2.data?.barcode_type ?? null));
  }, [product.data, productV2.data, reset]);

  const imagePreview = useMemo(() => (image ? URL.createObjectURL(image) : null), [image]);
  useEffect(() => () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);
  const seoPreview = useMemo(() => (seoImage ? URL.createObjectURL(seoImage) : null), [seoImage]);
  useEffect(() => () => {
    if (seoPreview) URL.revokeObjectURL(seoPreview);
  }, [seoPreview]);

  const discountType = watch('discount_type');
  const productType = watch('product_type');
  const categoryId = watch('category');
  const unitId = watch('unit');
  const includesGst = watch('price_includes_gst');
  const taxRate = watch('tax_percentage');
  // Units follow the category (its own, else its parent's); every unit when the category sets none.
  const unitChoices = useMemo(
    () => unitsForCategory(categories.data ?? [], units.data ?? [], categoryId, unitId),
    [categories.data, units.data, categoryId, unitId],
  );

  /** Compress a chosen photo; returns null (and says why) when it can't be used. */
  const prepareImage = async (f: File | undefined, which: 'image' | 'seo'): Promise<File | null> => {
    if (!f) return null;
    setCompressing(true);
    try {
      const out = await compressImage(f);
      if (out.file.size > MAX_IMAGE_BYTES) {
        toast.error('Image is larger than 15 MB');
        return null;
      }
      if (which === 'image') {
        setImageNote(out.compressed ? `Compressed ${formatBytes(out.originalBytes)} → ${formatBytes(out.bytes)}` : formatBytes(out.bytes));
      }
      return out.file;
    } finally {
      setCompressing(false);
    }
  };

  /** Product data is saved first (small and fast); photos follow on their own, and wait on the device if the
   * connection can't carry them now. */
  const uploadPhotos = async (id: number, name: string): Promise<UploadOutcome[]> => {
    const jobs = [
      ...(image ? [{ field: 'image' as const, file: image, removeBackground }] : []),
      ...(seoImage ? [{ field: 'seo_image' as const, file: seoImage, removeBackground: false }] : []),
    ];
    const outcomes: UploadOutcome[] = [];
    for (const j of jobs) {
      setUploadProgress(0);
      outcomes.push(
        await uploadProductImage(
          { productId: id, productName: name, field: j.field, file: j.file, fileName: j.file.name, removeBackground: j.removeBackground },
          { onProgress: setUploadProgress, delays: [2_000] },
        ),
      );
    }
    setUploadProgress(null);
    return outcomes;
  };

  const onSubmit = handleSubmit(async (values) => {
    const payload = toProductPayload(values, !isEdit);
    const barcode = values.barcode?.trim() ?? '';
    const createPayload = barcode
      ? { ...payload, barcode, barcode_type: values.barcode_type }
      : generateBarcode
        ? { ...payload, generate_barcode: true }
        : payload;
    try {
      const saved = isEdit ? await update({ id: productId, data: payload }).unwrap() : await create(createPayload as typeof payload).unwrap();
      const photos = await uploadPhotos(saved.id, values.name || saved.sku);
      const queued = photos.some((o) => o.kind === 'queued');
      const rejected = photos.find((o): o is Extract<UploadOutcome, { kind: 'rejected' }> => o.kind === 'rejected');
      if (rejected) toast.error('Product saved, but the photo was refused', rejected.reason);
      else if (queued) toast.warning('Product saved. The photo will upload when your internet is better.', 'You can keep working; it uploads in the background.');
      if (!queued && !rejected) toast.success(
        isEdit ? 'Product updated' : 'Product created',
        image && removeBackground
          ? `SKU ${saved.sku}. Removing the photo background: the new photo shows in about a minute.`
          : `SKU ${saved.sku}`,
      );
      navigate('/products');
    } catch (err) {
      if (isApiError(err)) {
        const map: Record<string, keyof ProductFormValues> = { stock: 'initialStock' };
        for (const [field, msg] of Object.entries(err.fieldErrors)) {
          const key = (map[field] ?? field) as keyof ProductFormValues;
          if (key in emptyProduct) setError(key, { message: msg });
        }
      }
      toast.error('Could not save product', err);
    }
  });

  const onDelete = async () => {
    try {
      await remove(productId).unwrap();
      toast.success('Product deleted');
      navigate('/products');
    } catch (err) {
      toast.error('Could not delete product', err);
    }
  };

  if (isEdit && product.error) return <ErrorState error={product.error} onRetry={product.refetch} />;
  if (isEdit && product.isLoading) return <Skeleton className="h-96 w-full" />;

  const saving = createState.isLoading || updateState.isLoading || uploadProgress !== null || compressing;

  return (
    <>
      <PageHeader
        backTo="/products"
        title={isEdit ? product.data?.name ?? 'Edit product' : 'Add product'}
        description={isEdit ? `SKU ${product.data?.sku} · generated by the server` : 'SKU is generated by the server when you save.'}
        actions={
          isEdit ? (
            <Button variant="outline" leftIcon={<Trash2 className="h-4 w-4" />} onClick={() => setConfirmDelete(true)}>
              Delete
            </Button>
          ) : undefined
        }
      />
      <form onSubmit={onSubmit} noValidate className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Card>
            <CardHeader title="Basic information" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field label="Product name" error={errors.name?.message} required className="sm:col-span-2">
                <Input {...register('name')} />
              </Field>
              <Field label="Product type" error={errors.product_type?.message} required>
                <Select {...register('product_type')}>
                  {PRODUCT_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Category" error={errors.category?.message}>
                <Select
                  {...register('category', {
                    // Picking another category clears a unit it doesn't use.
                    onChange: (e: { target: { value: string } }) => {
                      if (!unitFitsCategory(categories.data ?? [], units.data ?? [], e.target.value, getValues('unit'))) setValue('unit', '');
                    },
                  })}
                  disabled={categories.isLoading}
                >
                  <option value="">Uncategorised</option>
                  {(categories.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.parent_category_name ? `${c.parent_category_name} › ${c.name}` : c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Unit of measurement"
                error={errors.unit?.message}
                hint={unitChoices.limited ? 'Units used for this category.' : undefined}
              >
                <Select {...register('unit')} disabled={units.isLoading || categories.isLoading}>
                  <option value="">Not specified</option>
                  {unitChoices.units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.code})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Short description" error={errors.short_description?.message} className="sm:col-span-2" hint="One line shown in lists, up to 500 characters.">
                <Input maxLength={500} {...register('short_description')} />
              </Field>
              <Field label="Full description" error={errors.description?.message} className="sm:col-span-2">
                <Textarea rows={5} {...register('description')} />
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Brand & origin" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field label="Brand" error={errors.brand_name?.message} hint="Pick a suggested brand or type your own.">
                <Input list="brand-suggestions" autoComplete="off" {...register('brand_name')} />
              </Field>
              <datalist id="brand-suggestions">
                {(brands.data ?? []).map((b) => (
                  <option key={b.id} value={b.name} />
                ))}
              </datalist>
              <Field label="Manufacturer" error={errors.manufacturer_name?.message}>
                <Input {...register('manufacturer_name')} />
              </Field>
              <Field label="Marketed by" error={errors.marketed_by?.message}>
                <Input {...register('marketed_by')} />
              </Field>
              <Field label="Country of origin" error={errors.country_of_origin?.message}>
                <Input {...register('country_of_origin')} />
              </Field>
              <Field label="FSSAI licence no." error={errors.fssai_license_no?.message}>
                <Input {...register('fssai_license_no')} />
              </Field>
              <Field label="Expiry date" error={errors.expiry_date?.message}>
                <Input type="date" {...register('expiry_date')} />
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Pack size" description="For packs: e.g. a pack of 5 × 100 g." />
            <CardBody className="grid gap-4 sm:grid-cols-3">
              <Field label="Items in pack" error={errors.pack_count?.message} hint="Pack of 5 → 5">
                <Input inputMode="numeric" {...register('pack_count')} />
              </Field>
              <Field label="Size of one item" error={errors.net_quantity?.message} hint="e.g. 100">
                <Input inputMode="decimal" {...register('net_quantity')} />
              </Field>
              <Field label="Unit" error={errors.net_unit?.message} hint="g, ml, pcs, dozen…">
                <Select {...register('net_unit')} disabled={units.isLoading}>
                  <option value="">Not specified</option>
                  {(units.data ?? []).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.code})
                    </option>
                  ))}
                </Select>
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Pricing & tax" description="For one pack. Prices are validated and stored by the server; the POS uses the server's final price." />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field label="Selling price (₹)" error={errors.price?.message} required>
                <Input inputMode="decimal" {...register('price')} />
              </Field>
              <Field label="MRP (₹)" error={errors.mrp?.message} required>
                <Input inputMode="decimal" {...register('mrp')} />
              </Field>
              <Field label="GST %" error={errors.tax_percentage?.message}>
                <Input inputMode="decimal" {...register('tax_percentage')} />
              </Field>
              <div className="flex flex-col justify-end gap-1 pb-1">
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox {...register('price_includes_gst')} /> Price includes GST
                </label>
                <p className="text-xs text-ink-subtle">
                  {includesGst
                    ? 'Customers see “Inclusive of GST”.'
                    : `GST is added at checkout${taxRate ? ` (+ ${taxRate}%)` : ''}.`}
                </p>
              </div>
              <Field label="Discount type" error={errors.discount_type?.message}>
                <Select {...register('discount_type')}>
                  <option value="">No discount</option>
                  <option value="percentage">Percentage</option>
                  <option value="fixed">Fixed amount</option>
                </Select>
              </Field>
              <Field label={discountType === 'percentage' ? 'Discount (%)' : 'Discount (₹)'} error={errors.discount_value?.message}>
                <Input inputMode="decimal" disabled={!discountType} {...register('discount_value')} />
              </Field>
              <Field label="Discount starts" error={errors.discount_start?.message}>
                <Input type="date" disabled={!discountType} {...register('discount_start')} />
              </Field>
              <Field label="Discount ends" error={errors.discount_end?.message}>
                <Input type="date" disabled={!discountType} {...register('discount_end')} />
              </Field>
              {isEdit && productV2.data && (
                <p className="text-sm text-ink-muted sm:col-span-2">
                  Current final price (server): <span className="font-semibold text-ink">{formatCurrency(productV2.data.final_price)}</span>
                </p>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Inventory & barcode" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              {isEdit ? (
                <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 rounded-md bg-ink/[0.03] p-3">
                  <div>
                    <p className="text-sm font-medium">Current stock: {formatNumber(product.data?.stock)}</p>
                    <p className="text-xs text-ink-muted">Editing details never changes stock. Use a stock operation so the change is validated by the server.</p>
                  </div>
                  <Link to={`/inventory?product=${productId}`}>
                    <Button type="button" variant="outline" size="sm" leftIcon={<Boxes className="h-4 w-4" />}>
                      Adjust stock
                    </Button>
                  </Link>
                </div>
              ) : (
                <Field label="Initial stock" error={errors.initialStock?.message} required>
                  <Input inputMode="numeric" {...register('initialStock')} />
                </Field>
              )}
              <Field label="Low-stock alert at" error={errors.low_stock_threshold?.message} hint="Flagged when stock is at or below this level.">
                <Input inputMode="numeric" {...register('low_stock_threshold')} />
              </Field>
              {isEdit ? (
                <div className="sm:col-span-2">
                  <ProductBarcodesPanel productId={productId} />
                </div>
              ) : (
                <>
                  <Field label="Barcode" controlId="product-barcode" error={errors.barcode?.message} hint="Scan it with the camera or a handheld scanner, or type it. Must be unique in your shop.">
                    <div className="flex gap-2">
                      <Input
                        id="product-barcode"
                        autoComplete="off"
                        aria-invalid={errors.barcode ? true : undefined}
                        aria-describedby={errors.barcode ? 'product-barcode-error' : 'product-barcode-hint'}
                        className="min-w-0 flex-1"
                        {...register('barcode')}
                      />
                      <CameraScanButton
                        onScan={(code, type) => {
                          setValue('barcode', code, { shouldDirty: true, shouldValidate: true });
                          if ((BARCODE_TYPES as readonly string[]).includes(type)) setValue('barcode_type', type as (typeof BARCODE_TYPES)[number], { shouldDirty: true });
                        }}
                      />
                    </div>
                  </Field>
                  <Field label="Barcode type" error={errors.barcode_type?.message}>
                    <Select {...register('barcode_type')}>
                      {BARCODE_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <div className="sm:col-span-2 space-y-1">
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox checked={generateBarcode} disabled={Boolean(watch('barcode')?.trim())} onChange={(e) => setGenerateBarcode(e.target.checked)} />
                      Generate a shop barcode for this product
                    </label>
                    <p className="text-xs text-ink-muted">
                      {watch('barcode')?.trim()
                        ? 'The barcode above is used.'
                        : barcodeSettings.data?.auto_generate
                          ? 'Your shop generates barcodes automatically for products without one, so this one gets a barcode either way.'
                          : 'A Code 128 barcode (TNBS…) that scans on your POS and prints on labels.'}
                    </p>
                  </div>
                </>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Identification & dimensions" />
            <CardBody className="grid gap-4 sm:grid-cols-4">
              <Field label="Shipping weight (kg)" error={errors.weight?.message} hint="Packed weight, used for delivery">
                <Input inputMode="decimal" {...register('weight')} />
              </Field>
              <Field label="Length" error={errors.length?.message}>
                <Input inputMode="decimal" {...register('length')} />
              </Field>
              <Field label="Width" error={errors.width?.message}>
                <Input inputMode="decimal" {...register('width')} />
              </Field>
              <Field label="Height" error={errors.height?.message}>
                <Input inputMode="decimal" {...register('height')} />
              </Field>
            </CardBody>
          </Card>

          {productType === 'SERVICE' && (
            <Card>
              <CardHeader title="Service details" />
              <CardBody className="grid gap-4 sm:grid-cols-2">
                <Field label="Estimated duration (minutes)" error={errors.service_duration_minutes?.message}>
                  <Input inputMode="numeric" {...register('service_duration_minutes')} />
                </Field>
                <label className="flex items-center gap-2 pt-6 text-sm">
                  <Checkbox {...register('service_location_required')} /> Customer location required
                </label>
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader title="SEO" description="How the product appears in search results and when shared." />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field label="SEO title" error={errors.seo_title?.message} className="sm:col-span-2">
                <Input {...register('seo_title')} />
              </Field>
              <Field label="SEO description" error={errors.seo_description?.message} className="sm:col-span-2">
                <Textarea rows={2} {...register('seo_description')} />
              </Field>
              <Field label="SEO keywords / tags" error={errors.seo_keywords?.message} hint="Comma separated" className="sm:col-span-2">
                <Input {...register('seo_keywords')} />
              </Field>
            </CardBody>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Images" />
            <CardBody>
              <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-line p-4 text-center hover:border-brand-300">
                {imagePreview || product.data?.image ? (
                  <img src={imagePreview ?? product.data!.image!} alt="Product" className="max-h-48 rounded object-contain" />
                ) : (
                  <ImagePlus className="h-8 w-8 text-ink-subtle" aria-hidden />
                )}
                <span className="text-sm text-ink-muted">
                  {compressing ? 'Making the photo smaller…' : image ? (imageNote ?? image.name) : 'Choose an image (JPG/PNG/WebP)'}
                </span>
                <input
                  type="file"
                  aria-label="Product photo"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={async (e) => {
                    const f = await prepareImage(e.target.files?.[0], 'image');
                    if (f) setImage(f);
                  }}
                />
              </label>
              <label className={`mt-3 flex items-start gap-2 text-sm ${image ? '' : 'opacity-60'}`}>
                <Checkbox
                  checked={removeBackground}
                  disabled={!image}
                  onChange={(e) => setRemoveBackground(e.target.checked)}
                  aria-describedby="remove-bg-help"
                />
                <span>
                  Remove background
                  <span id="remove-bg-help" className="block text-xs text-ink-muted">
                    {image
                      ? 'Puts the item on a plain white background. Works best with one item per photo.'
                      : 'Choose a new photo to use this.'}
                  </span>
                </span>
              </label>
              <p className="mt-2 text-xs text-ink-subtle">
                Photos are made smaller on your phone before upload (under 250 KB), so they go up even on slow internet. If the
                connection drops, the photo waits on this device and uploads by itself later.
              </p>
              <div className="mt-4 border-t border-line pt-3">
                <p className="text-sm font-medium">SEO / social image</p>
                <p className="mb-2 text-xs text-ink-muted">Shown when the product is shared. Optional.</p>
                {(seoImage || product.data?.seo_image) && (
                  <img src={seoPreview ?? product.data!.seo_image!} alt="SEO" className="mb-2 max-h-24 rounded object-contain" />
                )}
                <input
                  type="file"
                  aria-label="SEO / social image"
                  accept="image/jpeg,image/png,image/webp"
                  className="block w-full text-xs file:mr-2 file:rounded-md file:border file:border-line file:bg-surface file:px-2 file:py-1"
                  onChange={async (e) => {
                    const f = await prepareImage(e.target.files?.[0], 'seo');
                    if (f) setSeoImage(f);
                  }}
                />
              </div>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Status" />
            <CardBody className="space-y-2">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox {...register('is_active')} /> Active — visible to customers and in the POS
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox {...register('is_returnable')} /> Returnable
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox {...register('is_refundable')} /> Refundable
              </label>
            </CardBody>
          </Card>
          <div className="flex gap-2">
            <Button type="submit" className="flex-1" loading={saving}>
              {uploadProgress !== null ? `Uploading photo ${Math.round(uploadProgress * 100)}%` : isEdit ? 'Save changes' : 'Create product'}
            </Button>
            <Button type="button" variant="outline" onClick={() => navigate('/products')}>
              Cancel
            </Button>
          </div>
        </div>
      </form>
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={onDelete}
        loading={removeState.isLoading}
        tone="danger"
        title="Delete this product?"
        description="It will be removed from your shop and POS. This cannot be undone."
        confirmLabel="Delete product"
      />
    </>
  );
}
