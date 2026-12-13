import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, FileDown, Printer } from "lucide-react";
import { Button, Skeleton } from "@/components/ui";
import { ErrorState } from "@/components/feedback/ErrorState";
import { EmptyState } from "@/components/feedback/EmptyState";
import { cn } from "@/utils/cn";
import { useGetShopQrQuery } from "./api";
import { QR_CARD_DESIGNS, QrCard } from "./QrCard";
import { pages, useQrDesign } from "./qrDesign";
import { isTouchDevice, safeFilename, saveFile, sheetPdfBlob } from "./qrExport";
import { useToast } from "@/hooks/useToast";

type Layout = "sheet10" | "sheet6" | "single" | "poster";

/** Every layout prints the same 4 × 2 in card; `page` is the @page rule, `perPage` the cards on one sheet. */
const LAYOUTS: {
  value: Layout;
  label: string;
  hint: string;
  page: string;
  perPage: number;
}[] = [
  {
    value: "sheet6",
    label: "A4 · 6 cards",
    hint: "Any printer. Cut along the edges.",
    page: "size: A4 landscape; margin: 10mm;",
    perPage: 6,
  },
  {
    value: "sheet10",
    label: "A4 · 10 cards",
    hint: "Print shops / printers that print close to the edge (3 mm).",
    page: "size: A4; margin: 3mm;",
    perPage: 10,
  },
  {
    value: "single",
    label: "Single 4 × 2 in card",
    hint: "Card printer or print shop cardstock, one card per page.",
    page: "size: 4in 2in; margin: 0;",
    perPage: 1,
  },
  {
    value: "poster",
    label: "Counter poster",
    hint: "The same card, large, on an A4 landscape page.",
    page: "size: A4 landscape; margin: 10mm;",
    perPage: 1,
  },
];

/** Print layout for the shop's QR card(s): a 4 in × 2 in landscape card that says it is not a payment QR. */
export function QrPrintPage() {
  const [params] = useSearchParams();
  const only = params.get("code");
  const [layout, setLayout] = useState<Layout>("sheet6");
  const [design, setDesign] = useQrDesign();
  const [copies, setCopies] = useState(1);
  const { data, isLoading, error, refetch } = useGetShopQrQuery();
  const spec = LAYOUTS.find((l) => l.value === layout)!;
  const toast = useToast();
  const [makingPdf, setMakingPdf] = useState(false);
  // Phones often can't print from a web page (in-app browsers, home-screen apps): there the PDF comes first.
  const touch = isTouchDevice();

  useEffect(() => {
    const style = document.createElement("style");
    style.textContent = `@page { ${spec.page} }`;
    document.head.appendChild(style);
    return () => style.remove();
  }, [spec.page]);

  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (isLoading || !data) return <Skeleton className="m-6 h-96" />;
  const codes = data.codes.filter((c) => !only || c.code === only);
  const items = codes.flatMap((c) =>
    Array.from({ length: copies }, (_, i) => ({ c, key: `${c.code}-${i}` })),
  );
  const sample = codes[0];

  const savePdf = async () => {
    setMakingPdf(true);
    try {
      const blob = await sheetPdfBlob(
        layout,
        items.map(({ c }) => ({
          key: c.code,
          card: { shopName: data.shop.name, qrSvg: c.qr_svg, code: c.code, tableNumber: c.table_number, design },
        })),
      );
      const name = `${safeFilename(data.shop.name)}-qr-${only ?? "cards"}.pdf`;
      if ((await saveFile(blob, name)) === "downloaded") {
        toast.success("PDF downloaded", "Open it and print at 100% / actual size, or send it to a print shop.");
      }
    } catch (err) {
      toast.error("Could not make the PDF", err);
    } finally {
      setMakingPdf(false);
    }
  };

  return (
    <div className="min-h-full bg-canvas py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 max-w-[297mm] space-y-4 px-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to="/profile/qr">
            <Button
              variant="outline"
              leftIcon={<ArrowLeft className="h-4 w-4" />}
            >
              Back
            </Button>
          </Link>
          <div className="flex flex-wrap gap-2">
            <Button
              variant={touch ? "primary" : "outline"}
              onClick={() => void savePdf()}
              loading={makingPdf}
              leftIcon={<FileDown className="h-4 w-4" />}
              disabled={!items.length}
            >
              Save as PDF
            </Button>
            <Button
              variant={touch ? "outline" : "primary"}
              onClick={() => window.print()}
              leftIcon={<Printer className="h-4 w-4" />}
              disabled={!items.length}
            >
              Print
            </Button>
          </div>
        </div>
        {touch && (
          <p className="text-xs text-ink-muted">
            On a phone, use <span className="font-medium">Save as PDF</span>: share it to your printer app, save it, or send it to a print shop on
            WhatsApp. If <span className="font-medium">Print</span> does nothing in your app, the PDF always works.
          </p>
        )}

        <section>
          <h2 className="mb-2 text-sm font-semibold">Design</h2>
          <div
            className="grid gap-3 sm:grid-cols-3"
            role="radiogroup"
            aria-label="Card design"
          >
            {QR_CARD_DESIGNS.map((d) => (
              <button
                key={d.value}
                type="button"
                role="radio"
                aria-checked={design === d.value}
                aria-label={d.label}
                onClick={() => setDesign(d.value)}
                className={cn(
                  "overflow-hidden rounded-lg border-2 bg-surface p-2 text-left",
                  design === d.value ? "border-brand-600" : "border-line",
                )}
              >
                {sample && (
                  <div className="flex justify-center rounded bg-ink/[0.04] p-2">
                    <QrCard
                      shopName={data.shop.name}
                      qrSvg={sample.qr_svg}
                      code={sample.code}
                      tableNumber={sample.table_number}
                      design={d.value}
                      style={{ zoom: 0.6 }}
                    />
                  </div>
                )}
                <span className="mt-2 block text-sm font-medium">
                  {d.label}
                </span>
                <span className="block text-xs text-ink-muted">{d.hint}</span>
              </button>
            ))}
          </div>
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold">Print layout</h2>
          <div
            className="flex flex-wrap gap-2"
            role="radiogroup"
            aria-label="Print layout"
          >
            {LAYOUTS.map((l) => (
              <button
                key={l.value}
                type="button"
                role="radio"
                aria-checked={layout === l.value}
                onClick={() => setLayout(l.value)}
                className={cn(
                  "rounded-md border px-3 py-2 text-left text-sm",
                  layout === l.value
                    ? "border-brand-600 bg-brand-50 text-brand-800"
                    : "border-line bg-surface",
                )}
              >
                <span className="block font-medium">{l.label}</span>
                <span className="block text-xs text-ink-muted">{l.hint}</span>
              </button>
            ))}
            <label className="flex items-center gap-2 rounded-md border border-line bg-surface px-3 text-sm">
              Copies
              <input
                type="number"
                min={1}
                max={40}
                value={copies}
                onChange={(e) =>
                  setCopies(
                    Math.min(40, Math.max(1, Number(e.target.value) || 1)),
                  )
                }
                className="w-14 rounded border border-line bg-surface px-1 py-1"
              />
            </label>
          </div>
          <p className="mt-2 text-xs text-ink-subtle">
            Each card is 4 in × 2 in (10.2 × 5.1 cm). In the print dialog choose
            Scale: 100% (or "Actual size") and turn off headers/footers.
          </p>
        </section>
      </div>

      {items.length === 0 ? (
        <EmptyState title="No QR codes to print" />
      ) : (
        // On screen the sheet scrolls sideways inside its own box (two 4-inch cards are wider than a phone) instead of
        // widening the whole page; printing is unaffected.
        <div className="overflow-x-auto print:overflow-visible">
          <div className="print-area print-a4 mx-auto w-fit space-y-6 print:space-y-0">
            {pages(items, spec.perPage).map((page, i) => (
              <div
                key={i}
                data-print-page
                className={cn(
                  "bg-white p-4 shadow-card [break-after:page] last:[break-after:auto] print:p-0 print:shadow-none",
                  layout === "sheet10" &&
                    "grid grid-cols-[4in_4in] content-start",
                  layout === "sheet6" &&
                    "grid grid-cols-[4in_4in] content-start justify-center gap-[6mm]",
                  (layout === "single" || layout === "poster") &&
                    "flex items-center justify-center",
                )}
              >
                {page.map(({ c, key }) => (
                  <QrCard
                    key={key}
                    shopName={data.shop.name}
                    qrSvg={c.qr_svg}
                    code={c.code}
                    tableNumber={c.table_number}
                    design={design}
                    style={layout === "poster" ? { zoom: 2.5 } : undefined}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
