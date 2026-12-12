import { useEffect, useState } from "react";
import { Button, Dialog, Field, Input } from "@/components/ui";
import { useToast } from "@/hooks/useToast";
import { isApiError } from "@/services/api/errors";
import { isValidIndianMobile, normalizeIndianMobile } from "@/utils/phone";
import type { PosTabKind } from "@/types/api";
import { usePosOpenTabMutation } from "./api";

/** Opens a tab for a table or a customer; when one is already open under that name, offers to use it. */
export function OpenTabDialog({
  open,
  onClose,
  onOpened,
}: {
  open: boolean;
  onClose: () => void;
  onOpened: (tabId: number) => void;
}) {
  const toast = useToast();
  const [openTab, state] = usePosOpenTabMutation();
  const [kind, setKind] = useState<PosTabKind>("table");
  const [label, setLabel] = useState("");
  const [phone, setPhone] = useState("");
  const [existing, setExisting] = useState<{
    id: number;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setLabel("");
      setPhone("");
      setExisting(null);
    }
  }, [open]);

  const phoneInvalid = phone.trim() !== "" && !isValidIndianMobile(phone);
  const canSubmit = label.trim() !== "" && !phoneInvalid;

  const submit = async () => {
    setExisting(null);
    try {
      const tab = await openTab({
        kind,
        label: label.trim(),
        customer_name: kind === "customer" ? label.trim() : "",
        customer_phone: phone.trim() ? normalizeIndianMobile(phone) : "",
      }).unwrap();
      toast.success(`Tab opened for ${tab.display_name}`);
      onOpened(tab.id);
    } catch (err) {
      if (isApiError(err) && err.status === 409 && err.code === "tab_exists") {
        const raw = err.raw as { tab_id?: number | null } | undefined;
        if (raw?.tab_id)
          return setExisting({ id: raw.tab_id, message: err.message });
      }
      toast.error("Could not open the tab", err);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Open a tab"
      description="Add rounds to the tab as they are served; take the payment once, when the customer leaves."
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {existing ? (
            <Button onClick={() => onOpened(existing.id)}>
              Use the open tab
            </Button>
          ) : (
            <Button
              onClick={submit}
              disabled={!canSubmit}
              loading={state.isLoading}
            >
              Open tab
            </Button>
          )}
        </>
      }
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSubmit && !existing) void submit();
        }}
      >
        <div
          className="grid grid-cols-2 gap-2"
          role="radiogroup"
          aria-label="Tab for"
        >
          {(["table", "customer"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => {
                setKind(k);
                setExisting(null);
              }}
              className={`rounded-md border px-3 py-2 text-sm font-medium ${kind === k ? "border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-200" : "border-line text-ink-muted hover:text-ink"}`}
            >
              {k === "table" ? "Table" : "Customer"}
            </button>
          ))}
        </div>
        <Field
          label={kind === "table" ? "Table number or name" : "Customer name"}
          required
        >
          <Input
            autoFocus
            value={label}
            onChange={(e) => {
              setLabel(e.target.value);
              setExisting(null);
            }}
            placeholder={
              kind === "table" ? "e.g. 4 or Terrace 2" : "e.g. Rahul"
            }
            maxLength={60}
          />
        </Field>
        <Field
          label="Phone (optional)"
          error={
            phoneInvalid
              ? "Enter a valid 10-digit mobile number or leave it blank."
              : undefined
          }
        >
          <Input
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            aria-invalid={phoneInvalid || undefined}
          />
        </Field>
        {existing && (
          <p
            role="alert"
            className="rounded-md border border-amber-400 bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-900/20 dark:text-amber-200"
          >
            {existing.message} Add to that tab instead, or use a different name.
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
