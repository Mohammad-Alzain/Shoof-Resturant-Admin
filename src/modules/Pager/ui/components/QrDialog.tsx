import { useEffect, useState } from "react";
import NiceModal, { useModal } from "@ebay/nice-modal-react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { getDirection } from "@/Translation/i18n";
import { fetchQr, type IPagerOrder } from "../../core/api";

const asDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** A slip with the order number, its QR and the typed code, built with DOM calls (never as HTML text). */
const printSlip = (image: string, number: string, code: string) => {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const view = frame.contentWindow;
  if (!doc || !view) return frame.remove();
  doc.body.style.cssText = "font-family:system-ui,sans-serif;text-align:center;margin:8px";
  const line = (text: string, size: string) => {
    const p = doc.createElement("p");
    p.textContent = text;
    p.style.cssText = `font-size:${size};font-weight:700;margin:6px 0;direction:ltr`;
    return p;
  };
  const img = doc.createElement("img");
  img.alt = "";
  img.style.cssText = "width:220px;height:220px";
  img.onload = () => {
    view.focus();
    view.print();
    setTimeout(() => frame.remove(), 60_000);
  };
  doc.body.append(line(number, "34px"), img, line(code, "22px"));
  img.src = image;
};

const QrDialog = NiceModal.create(({ order }: { order: IPagerOrder }) => {
  const modal = useModal();
  const { t } = useTranslation();
  const qr = useQuery({ queryKey: ["pager-qr", order.id], queryFn: async () => asDataUrl(await fetchQr(order.id)), staleTime: Infinity });
  const [image, setImage] = useState("");
  useEffect(() => setImage(qr.data ?? ""), [qr.data]);
  return (
    <Dialog open={modal.visible} onOpenChange={(o) => !o && modal.hide()}>
      <DialogContent dir={getDirection()} className="max-w-sm text-center">
        <DialogTitle className="font-display text-3xl">
          <bdi dir="ltr">{order.orderNumber}</bdi>
        </DialogTitle>
        <DialogDescription>{t("qr_scan_hint")}</DialogDescription>
        {image ? <img src={image} alt={t("pager_qr_alt", { n: order.orderNumber })} className="mx-auto size-56 rounded-xl border border-border bg-white p-2" /> : <Skeleton className="mx-auto size-56 rounded-xl" />}
        <p className="text-sm text-muted-foreground">
          {t("order_code")}{" "}
          <code dir="ltr" className="rounded-md bg-muted px-2 py-1 font-mono text-lg font-semibold tracking-widest text-foreground">{order.orderCode}</code>
        </p>
        <Button type="button" variant="primary" disabled={!image} onClick={() => printSlip(image, order.orderNumber, order.orderCode)}>
          <Printer />
          {t("print")}
        </Button>
      </DialogContent>
    </Dialog>
  );
});

export default QrDialog;
