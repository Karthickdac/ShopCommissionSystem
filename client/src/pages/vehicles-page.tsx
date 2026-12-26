import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { useShop } from "@/hooks/use-shop";
import { apiRequest } from "@/lib/queryClient";
import { printReportDocument, generateReportPDF, printBillDocument } from "@/utils/document-print";
import { VEHICLE_TYPES, VEHICLE_TYPE_LABELS } from "@shared/staff";
import { downloadCsv, inr, istToday } from "./finance-common";
import { AlertTriangle, Download, Fuel, Pencil, Plus, Printer, Trash2, Truck, Wrench } from "lucide-react";

async function api(method: string, url: string, body?: any) {
  const res = await apiRequest(method, url, body);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Request failed");
  return json;
}
const statusTa: Record<string, string> = { available: "கிடைக்கிறது", on_trip: "பயணத்தில்", maintenance: "பராமரிப்பு", inactive: "முடக்கம்",
  planned: "திட்டம்", loaded: "ஏற்றப்பட்டது", in_transit: "வழியில்", delivered: "வழங்கப்பட்டது", cancelled: "ரத்து" };

export default function VehiclesPage() {
  const { t } = useLanguage(); const { toast } = useToast(); const qc = useQueryClient();
  const { shop } = useShop();
  const [vehicleDialog, setVehicleDialog] = useState<any>(null);
  const [tripDialog, setTripDialog] = useState<any>(null);
  const [fuelDialog, setFuelDialog] = useState<any>(null);
  const [maintDialog, setMaintDialog] = useState<any>(null);
  const [from, setFrom] = useState(istToday().slice(0, 8) + "01"); const [to, setTo] = useState(istToday());
  const q = useQuery<any>({ queryKey: ["/api/vehicles"], queryFn: () => api("GET", "/api/vehicles") });
  const reportQ = useQuery<any>({ queryKey: ["/api/vehicles/reports", from, to],
    queryFn: () => api("GET", `/api/vehicles/reports?from=${from}&to=${to}`) });
  const vehicles = q.data?.vehicles ?? []; const trips = q.data?.trips ?? [];
  const branches = q.data?.branches ?? []; const dash = q.data?.dashboard ?? {};
  const mutate = useMutation({
    mutationFn: ({ method, url, body }: any) => api(method, url, body),
    onSuccess: (data: any) => { qc.invalidateQueries({ queryKey: ["/api/vehicles"] }); qc.invalidateQueries({ queryKey: ["/api/expenses"] });
      toast({ title: data?.warning || t("Saved", "சேமிக்கப்பட்டது") }); },
    onError: (e: any) => toast({ title: e.message, variant: "destructive" }),
  });
  const vehicleNo = (id: number) => vehicles.find((v: any) => v.id === id)?.vehicleNo ?? id;
  const periodTrips = trips.filter((tr: any) => {
    const d = new Date(tr.tripDate).toISOString().slice(0, 10);
    return d >= from && d <= to;
  });
  const registerDoc = () => ({
    shop: (shop as any) ?? {}, titleEn: "Load Register", titleTa: "லோடு பதிவேடு", period: `${from} to ${to}`,
    headers: ["Date", "Vehicle / வாகனம்", "From → To", "Driver", "Status", "Total Cost"],
    rows: periodTrips.map((tr: any) => [new Date(tr.tripDate).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }), vehicleNo(tr.vehicleId),
      `${tr.fromPlace || ""} → ${tr.toPlace || ""}`, tr.driverName || "",
      `${tr.status} / ${statusTa[tr.status] || tr.status}`, Number(tr.totalCost)]),
    totalsRow: ["", "", "", "", "Total / மொத்தம்",
      periodTrips.reduce((sum: number, tr: any) => sum + Number(tr.totalCost || 0), 0)],
    columnWidths: [13, 16, 28, 16, 15, 14],
  });
  const printRegister = () => printReportDocument(registerDoc() as any);
  const pdfRegister = () => {
    const doc = registerDoc();
    void generateReportPDF(doc.rows as any, "Load_Register", doc.headers, doc.titleEn, {
      titleTa: doc.titleTa, shopInfo: doc.shop, dateRange: { startDate: from, endDate: to },
    }).catch((e) => toast({ title: e.message, variant: "destructive" }));
  };
  const vehicleReportDoc = () => ({
    shop: (shop as any) ?? {}, titleEn: "Vehicle Report", titleTa: "வாகன அறிக்கை", period: `${from} to ${to}`,
    headers: ["Vehicle", "Trips", "Trip Cost", "Fuel", "Maintenance", "Mileage km/L"],
    rows: (reportQ.data?.byVehicle ?? []).map((r: any) =>
      [r.vehicle.vehicleNo, r.trips, r.cost, r.fuelCost, r.maintenanceCost, r.mileage ?? ""]),
    totalsRow: ["Total / மொத்தம்", "", reportQ.data?.totalTripCost ?? 0,
      reportQ.data?.totalFuel ?? 0, reportQ.data?.totalMaintenance ?? 0, ""],
    summaryLines: [
      `Driver-wise: ${(reportQ.data?.byDriver ?? []).map((d: any) => `${d.key} ${inr(d.amount)} (${d.count})`).join(" · ") || "-"}`,
      `Route freight: ${(reportQ.data?.byRoute ?? []).map((d: any) => `${d.key} ${inr(d.amount)} (${d.count})`).join(" · ") || "-"}`,
    ],
    summaryLinesTa: [
      `ஓட்டுநர் வாரியாக: ${(reportQ.data?.byDriver ?? []).map((d: any) => `${d.key} ${inr(d.amount)} (${d.count})`).join(" · ") || "-"}`,
      `வழி சரக்கு: ${(reportQ.data?.byRoute ?? []).map((d: any) => `${d.key} ${inr(d.amount)} (${d.count})`).join(" · ") || "-"}`,
    ],
  });
  const fuelDoc = () => ({
    shop: (shop as any) ?? {}, titleEn: "Fuel Log", titleTa: "எரிபொருள் பதிவு", period: `${from} to ${to}`,
    headers: ["Date", "Vehicle / வாகனம்", "Litres", "Odometer km", "Amount / தொகை"],
    rows: (q.data?.fuelLogs ?? []).map((f: any) =>
      [f.fuelDate, vehicleNo(f.vehicleId), Number(f.litres), f.odometerKm ?? "", Number(f.amount)]),
    totalsRow: ["", "", (q.data?.fuelLogs ?? []).reduce((a: number, f: any) => a + Number(f.litres || 0), 0),
      "Total / மொத்தம்", (q.data?.fuelLogs ?? []).reduce((a: number, f: any) => a + Number(f.amount || 0), 0)],
  });
  const maintDoc = () => ({
    shop: (shop as any) ?? {}, titleEn: "Maintenance Report", titleTa: "பராமரிப்பு அறிக்கை", period: `${from} to ${to}`,
    headers: ["Date", "Vehicle / வாகனம்", "Service", "Next Service", "Amount / தொகை"],
    rows: (q.data?.maintenanceLogs ?? []).map((m: any) =>
      [m.serviceDate, vehicleNo(m.vehicleId), m.serviceType,
       [m.nextServiceDate, m.nextServiceKm ? `${m.nextServiceKm} km` : ""].filter(Boolean).join(" / "),
       Number(m.cost)]),
    totalsRow: ["", "", "", "Total / மொத்தம்",
      (q.data?.maintenanceLogs ?? []).reduce((a: number, m: any) => a + Number(m.cost || 0), 0)],
  });
  const printTripSheet = (tr: any) => printBillDocument({
    shop: (shop as any) ?? {}, titleEn: "Load Trip Sheet", titleTa: "லோடு பயண சீட்டு",
    billNo: `TRIP-${tr.id}`,
    dateTime: new Date(tr.tripDate).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
    partyLabelEn: "Vehicle / Driver", partyLabelTa: "வாகனம் / ஓட்டுநர்",
    partyName: `${vehicleNo(tr.vehicleId)} • ${tr.driverName || "-"}`,
    partySub: `${tr.fromPlace || "-"} → ${tr.toPlace || "-"} • ${tr.status} / ${statusTa[tr.status] || ""}${tr.receivedBy ? ` • Received: ${tr.receivedBy}` : ""}`,
    items: (tr.items ?? []).map((i: any) => ({
      name: i.product || t("Load", "லோடு"),
      nameSub: [i.boxes ? `${i.boxes} boxes` : "", i.kg ? `${i.kg} kg` : ""].filter(Boolean).join(" • "),
      qty: i.kg ? Number(i.kg) : undefined, unit: "kg", amount: 0,
    })),
    charges: [
      { labelEn: "Freight", labelTa: "சரக்கு கட்டணம்", amount: Number(tr.freightCharge || 0) },
      { labelEn: "Hire", labelTa: "வாடகை", amount: Number(tr.hireCharge || 0) },
      { labelEn: "Loading", labelTa: "ஏற்றுதல்", amount: Number(tr.loadingCharge || 0) },
      { labelEn: "Unloading", labelTa: "இறக்குதல்", amount: Number(tr.unloadingCharge || 0) },
      { labelEn: "Ice", labelTa: "பனிக்கட்டி", amount: Number(tr.iceCharge || 0) },
      { labelEn: "Toll", labelTa: "சுங்கம்", amount: Number(tr.tollCharge || 0) },
      { labelEn: "Fuel", labelTa: "எரிபொருள்", amount: Number(tr.fuelCharge || 0) },
      { labelEn: "Driver Advance", labelTa: "ஓட்டுநர் முன்பணம்", amount: Number(tr.driverAdvance || 0) },
    ].filter((c) => c.amount !== 0),
    summary: [{ labelEn: "Total Trip Cost", labelTa: "மொத்த பயண செலவு", amount: Number(tr.totalCost || 0), bold: true }],
    amountInWordsFor: Math.abs(Number(tr.totalCost || 0)),
    signatureLabelEn: "Driver / Received By", signatureLabelTa: "ஓட்டுநர் / பெற்றவர் கையொப்பம்",
    paper: "A4",
  });
  return (
    <div className="mx-auto max-w-7xl space-y-4 p-3 sm:p-6">
      <div>
        <h1 className="text-2xl font-bold">{t("Vehicles & Loads", "வாகனம் & லோடு")}</h1>
        <p className="text-sm text-muted-foreground">{t("Vehicle master, load trips, fuel and maintenance", "வாகனம், லோடு பயணம், எரிபொருள், பராமரிப்பு")}</p>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[[t("Today's trips", "இன்றைய பயணம்"), dash.todayTrips ?? 0], [t("On trip / Available", "பயணம் / கிடைக்கிறது"), `${dash.onTrip ?? 0} / ${dash.available ?? 0}`],
          [t("Trip cost (month)", "பயண செலவு (மாதம்)"), inr(dash.tripCostMonth ?? 0)], [t("Fuel (month)", "எரிபொருள் (மாதம்)"), inr(dash.fuelCostMonth ?? 0)]]
          .map(([label, value]: any) => <Card key={label}><CardContent className="p-4">
            <div className="text-sm text-muted-foreground">{label}</div><div className="text-xl font-bold">{value}</div></CardContent></Card>)}
      </div>
      {!!dash.expiryAlerts?.length && <Card className="border-amber-300 bg-amber-50"><CardContent className="p-3 text-sm">
        <AlertTriangle className="mr-1 inline h-4 w-4 text-amber-600" />
        {dash.expiryAlerts.map((a: any) => `${a.vehicleNo} ${a.field.replace("Expiry", "")} ${a.expired ? "expired" : `expires in ${a.daysLeft}d`} (${a.date})`).join(" · ")}
      </CardContent></Card>}

      <Tabs defaultValue="vehicles">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="vehicles">{t("Vehicles", "வாகனங்கள்")}</TabsTrigger>
          <TabsTrigger value="trips">{t("Load Trips", "லோடு பயணம்")}</TabsTrigger>
          <TabsTrigger value="fuel">{t("Fuel & Maintenance", "எரிபொருள் & பராமரிப்பு")}</TabsTrigger>
          <TabsTrigger value="reports">{t("Reports", "அறிக்கைகள்")}</TabsTrigger>
        </TabsList>

        <TabsContent value="vehicles" className="space-y-3">
          <Button onClick={() => setVehicleDialog({})}><Plus className="mr-1 h-4 w-4" />{t("Add Vehicle", "வாகனம் சேர்")}</Button>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {vehicles.map((v: any) => <Card key={v.id}><CardContent className="space-y-2 p-4">
              <div className="flex items-start gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-700 text-white"><Truck /></div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold">{v.vehicleNo}</div>
                  <div className="text-sm text-muted-foreground">{VEHICLE_TYPE_LABELS[v.vehicleType]?.ta} / {VEHICLE_TYPE_LABELS[v.vehicleType]?.en} · {v.ownership === "hired" ? "Hired / வாடகை" : "Own / சொந்தம்"}</div>
                  <Badge variant={v.status === "available" ? "default" : "secondary"}>{statusTa[v.status]} / {v.status}</Badge>
                </div>
              </div>
              <div className="text-sm">{t("Driver", "ஓட்டுநர்")}: {v.driverName || "-"} {v.driverMobile || ""}</div>
              <div className="text-sm text-muted-foreground">
                {v.capacityKg && `${v.capacityKg} kg · `}{v.capacityBoxes && `${v.capacityBoxes} boxes · `}{v.fuelType}
                {v.mileage && ` · ${v.mileage} km/L`}
              </div>
              {!!v.alerts?.length && <div className="text-sm text-amber-700"><AlertTriangle className="mr-1 inline h-3 w-3" />
                {v.alerts.map((a: any) => `${a.field.replace("Expiry", "")}: ${a.date}`).join(", ")}</div>}
              <div className="flex flex-wrap gap-1">
                <Button size="sm" variant="outline" onClick={() => setVehicleDialog(v)}><Pencil className="h-3 w-3" /></Button>
                <Button size="sm" onClick={() => setTripDialog({ vehicleId: v.id })}>{t("New Load", "புதிய லோடு")}</Button>
                <Button size="sm" variant="outline" onClick={() => setFuelDialog({ vehicleId: v.id })}><Fuel className="h-3 w-3" /></Button>
                <Button size="sm" variant="outline" onClick={() => setMaintDialog({ vehicleId: v.id })}><Wrench className="h-3 w-3" /></Button>
                <Button size="sm" variant="ghost" onClick={() => confirm("Delete vehicle?") && mutate.mutate({ method: "DELETE", url: `/api/vehicles/${v.id}` })}><Trash2 className="h-3 w-3" /></Button>
              </div>
            </CardContent></Card>)}
          </div>
          {!vehicles.length && <p className="py-8 text-center text-muted-foreground">{t("No vehicles yet", "வாகனம் இல்லை")}</p>}
        </TabsContent>

        <TabsContent value="trips" className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setTripDialog({})}><Plus className="mr-1 h-4 w-4" />{t("New Load Trip", "புதிய லோடு")}</Button>
            <Button variant="outline" onClick={printRegister}><Printer className="mr-1 h-4 w-4" />{t("Load Register", "லோடு பதிவேடு")}</Button>
            <Button variant="outline" onClick={pdfRegister}>PDF</Button>
          </div>
          <div className="space-y-2">
            {trips.map((tr: any) => <Card key={tr.id}><CardContent className="space-y-2 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <b>{vehicleNo(tr.vehicleId)}</b>
                <span>{tr.fromPlace || "-"} → {tr.toPlace || "-"}</span>
                <Badge>{statusTa[tr.status]} / {tr.status}</Badge>
                <span className="text-sm text-muted-foreground">{new Date(tr.tripDate).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</span>
                <span className="ml-auto font-bold">{inr(Number(tr.totalCost))}</span>
              </div>
              <div className="text-sm text-muted-foreground">
                {t("Driver", "ஓட்டுநர்")}: {tr.driverName || "-"} · Freight {inr(Number(tr.freightCharge))} · Hire {inr(Number(tr.hireCharge))} ·
                Loading {inr(Number(tr.loadingCharge))} · Unloading {inr(Number(tr.unloadingCharge))} · Ice {inr(Number(tr.iceCharge))} ·
                Toll {inr(Number(tr.tollCharge))} · Fuel {inr(Number(tr.fuelCharge))} · Advance {inr(Number(tr.driverAdvance))}
                {tr.items?.length > 0 && <> · {tr.items.map((i: any) => `${i.product || ""} ${i.boxes || ""} boxes ${i.kg || ""}kg`).join(", ")}</>}
                {tr.receivedBy && <> · Received: {tr.receivedBy}</>}
              </div>
              <div className="flex flex-wrap gap-1">
                {["loaded", "in_transit", "delivered", "cancelled"].map((st) => (
                  <Button key={st} size="sm" variant={tr.status === st ? "default" : "outline"}
                    onClick={() => mutate.mutate({ method: "PATCH", url: `/api/vehicles/trips/${tr.id}`,
                      body: { status: st, receivedBy: st === "delivered" ? (prompt("Received by / பெற்றவர்") || undefined) : undefined } })}>
                    {statusTa[st]}</Button>
                ))}
                <Button size="sm" variant="outline" onClick={() => printTripSheet(tr)}><Printer className="mr-1 h-3 w-3" />{t("Trip Sheet", "பயண சீட்டு")}</Button>
                <Button size="sm" variant="outline" onClick={() => setTripDialog(tr)}><Pencil className="h-3 w-3" /></Button>
                {tr.expenseId ? <Badge variant="secondary">Paid / Expense ✓</Badge> :
                  <Button size="sm" onClick={() => mutate.mutate({ method: "POST", url: `/api/vehicles/trips/${tr.id}/pay`, body: {} })}>
                    {t("Pay (Transport expense)", "கொடு")}</Button>}
                <Button size="sm" variant="outline" onClick={() => mutate.mutate({ method: "PATCH", url: `/api/vehicles/trips/${tr.id}`, body: { sendWhatsApp: true } })}>
                  WhatsApp Driver</Button>
              </div>
            </CardContent></Card>)}
          </div>
          {!trips.length && <p className="py-8 text-center text-muted-foreground">{t("No load trips yet", "லோடு இல்லை")}</p>}
        </TabsContent>

        <TabsContent value="fuel" className="grid gap-4 lg:grid-cols-2">
          <Card><CardHeader><CardTitle className="text-base">{t("Fuel Log", "எரிபொருள்")}</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              <Button size="sm" onClick={() => setFuelDialog({})}><Plus className="mr-1 h-3 w-3" />{t("Add Fuel", "எரிபொருள் சேர்")}</Button>
              {(q.data?.fuelLogs ?? []).map((f: any) => <div key={f.id} className="flex justify-between border-b pb-1 text-sm">
                <span>{f.fuelDate} · {vehicleNo(f.vehicleId)} · {f.litres}L {f.odometerKm ? `· ${f.odometerKm} km` : ""}</span><b>{inr(Number(f.amount))}</b></div>)}
            </CardContent></Card>
          <Card><CardHeader><CardTitle className="text-base">{t("Maintenance", "பராமரிப்பு")}</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              <Button size="sm" onClick={() => setMaintDialog({})}><Plus className="mr-1 h-3 w-3" />{t("Add Service", "சேவை சேர்")}</Button>
              {(q.data?.maintenanceLogs ?? []).map((m: any) => <div key={m.id} className="flex justify-between border-b pb-1 text-sm">
                <span>{m.serviceDate} · {vehicleNo(m.vehicleId)} · {m.serviceType}
                  {m.nextServiceDate && ` · Next: ${m.nextServiceDate}`}{m.nextServiceKm && ` / ${m.nextServiceKm} km`}</span><b>{inr(Number(m.cost))}</b></div>)}
            </CardContent></Card>
        </TabsContent>

        <TabsContent value="reports" className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input type="date" className="w-44" value={from} onChange={(e) => setFrom(e.target.value)} />
            <Input type="date" className="w-44" value={to} onChange={(e) => setTo(e.target.value)} />
            <Button variant="outline" onClick={() => printReportDocument(vehicleReportDoc() as any)}><Printer className="mr-1 h-4 w-4" />{t("Print", "அச்சிடு")}</Button>
            <Button variant="outline" onClick={pdfRegister}>PDF</Button>
            <Button variant="outline" onClick={() => printReportDocument(fuelDoc() as any)}>{t("Fuel Log", "எரிபொருள்")}</Button>
            <Button variant="outline" onClick={() => printReportDocument(maintDoc() as any)}>{t("Maintenance", "பராமரிப்பு")}</Button>
            <Button variant="outline" onClick={() => downloadCsv("vehicle-report.csv",
              ["Vehicle", "Trips", "Trip Cost", "Fuel", "Maintenance", "Mileage km/L"],
              (reportQ.data?.byVehicle ?? []).map((r: any) => [r.vehicle.vehicleNo, r.trips, r.cost, r.fuelCost, r.maintenanceCost, r.mileage ?? ""]))}>
              <Download className="mr-1 h-4 w-4" />Excel</Button>
          </div>
          <p className="text-sm">Trip cost: <b>{inr(reportQ.data?.totalTripCost ?? 0)}</b> · Fuel: <b>{inr(reportQ.data?.totalFuel ?? 0)}</b> ·
            Maintenance: <b>{inr(reportQ.data?.totalMaintenance ?? 0)}</b></p>
          <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b text-left"><th className="py-2">Vehicle</th><th>Trips</th><th>Trip Cost</th><th>Fuel</th><th>Maintenance</th><th>Mileage</th></tr></thead>
            <tbody>{(reportQ.data?.byVehicle ?? []).map((r: any) => <tr key={r.vehicle.id} className="border-b">
              <td className="py-2 font-medium">{r.vehicle.vehicleNo}</td><td>{r.trips}</td><td>{inr(r.cost)}</td>
              <td>{inr(r.fuelCost)}</td><td>{inr(r.maintenanceCost)}</td><td>{r.mileage ? `${r.mileage} km/L` : "-"}</td></tr>)}</tbody>
          </table></div>
          <p className="text-sm text-muted-foreground">
            Driver-wise: {(reportQ.data?.byDriver ?? []).map((d: any) => `${d.key} ${inr(d.amount)} (${d.count})`).join(" · ") || "-"}<br />
            Route freight: {(reportQ.data?.byRoute ?? []).map((d: any) => `${d.key} ${inr(d.amount)} (${d.count})`).join(" · ") || "-"}</p>
        </TabsContent>
      </Tabs>

      {vehicleDialog && <VehicleForm initial={vehicleDialog} branches={branches} onClose={() => setVehicleDialog(null)}
        onSave={(body: any) => { mutate.mutate(vehicleDialog.id
          ? { method: "PATCH", url: `/api/vehicles/${vehicleDialog.id}`, body }
          : { method: "POST", url: "/api/vehicles", body }); setVehicleDialog(null); }} />}
      {tripDialog && <TripForm initial={tripDialog} vehicles={vehicles} onClose={() => setTripDialog(null)}
        onSave={(body: any) => { mutate.mutate(tripDialog.id
          ? { method: "PATCH", url: `/api/vehicles/trips/${tripDialog.id}`, body }
          : { method: "POST", url: "/api/vehicles/trips", body }); setTripDialog(null); }} />}
      {fuelDialog && <SimpleForm title="Fuel / எரிபொருள்" initial={fuelDialog} vehicles={vehicles} fields={[
        ["date", "Date", "date"], ["litres", "Litres", "number"], ["amount", "Amount ₹", "number"], ["odometerKm", "Odometer km", "number"]]}
        onClose={() => setFuelDialog(null)} onSave={(body: any) => { mutate.mutate({ method: "POST", url: "/api/vehicles/fuel", body }); setFuelDialog(null); }} />}
      {maintDialog && <SimpleForm title="Maintenance / பராமரிப்பு" initial={maintDialog} vehicles={vehicles} fields={[
        ["date", "Date", "date"], ["serviceType", "Service type", "text"], ["cost", "Cost ₹", "number"],
        ["odometerKm", "Odometer km", "number"], ["nextServiceKm", "Next service km", "number"], ["nextServiceDate", "Next service date", "date"]]}
        onClose={() => setMaintDialog(null)} onSave={(body: any) => { mutate.mutate({ method: "POST", url: "/api/vehicles/maintenance", body }); setMaintDialog(null); }} />}
    </div>
  );
}
function Field({ label, ...props }: any) { return <div className="space-y-1"><Label>{label}</Label><Input {...props} /></div>; }
function VehicleForm({ initial, branches, onClose, onSave }: any) {
  const [f, setF] = useState<any>({ vehicleType: "mini_truck", ownership: "own", fuelType: "diesel", shopId: branches[0]?.id, ...initial });
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  return <Dialog open onOpenChange={onClose}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
    <DialogHeader><DialogTitle>{initial.id ? "Edit Vehicle" : "Add Vehicle / வாகனம் சேர்"}</DialogTitle></DialogHeader>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Vehicle No *" value={f.vehicleNo ?? ""} onChange={(e: any) => set("vehicleNo", e.target.value)} />
      <div className="space-y-1"><Label>Type / வகை</Label><Select value={f.vehicleType} onValueChange={(v) => set("vehicleType", v)}>
        <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
          {VEHICLE_TYPES.map((v) => <SelectItem key={v} value={v}>{VEHICLE_TYPE_LABELS[v].ta} / {VEHICLE_TYPE_LABELS[v].en}</SelectItem>)}
        </SelectContent></Select></div>
      <div className="space-y-1"><Label>Own / Hired</Label><Select value={f.ownership} onValueChange={(v) => set("ownership", v)}>
        <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
          <SelectItem value="own">Own / சொந்தம்</SelectItem><SelectItem value="hired">Hired / வாடகை</SelectItem></SelectContent></Select></div>
      <div className="space-y-1"><Label>Branch / கிளை</Label><Select value={String(f.shopId ?? "")} onValueChange={(v) => set("shopId", Number(v))}>
        <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
          {branches.map((b: any) => <SelectItem key={b.id} value={String(b.id)}>{b.name}</SelectItem>)}</SelectContent></Select></div>
      <Field label="Owner name" value={f.ownerName ?? ""} onChange={(e: any) => set("ownerName", e.target.value)} />
      <Field label="Owner mobile" value={f.ownerMobile ?? ""} onChange={(e: any) => set("ownerMobile", e.target.value)} />
      <Field label="Driver name / ஓட்டுநர்" value={f.driverName ?? ""} onChange={(e: any) => set("driverName", e.target.value)} />
      <Field label="Driver mobile" value={f.driverMobile ?? ""} onChange={(e: any) => set("driverMobile", e.target.value)} />
      <Field label="Capacity kg" type="number" value={f.capacityKg ?? ""} onChange={(e: any) => set("capacityKg", e.target.value)} />
      <Field label="Capacity boxes" type="number" value={f.capacityBoxes ?? ""} onChange={(e: any) => set("capacityBoxes", e.target.value)} />
      <Field label="RC expiry" type="date" value={f.rcExpiry ?? ""} onChange={(e: any) => set("rcExpiry", e.target.value)} />
      <Field label="Insurance expiry" type="date" value={f.insuranceExpiry ?? ""} onChange={(e: any) => set("insuranceExpiry", e.target.value)} />
      <Field label="Permit expiry" type="date" value={f.permitExpiry ?? ""} onChange={(e: any) => set("permitExpiry", e.target.value)} />
      <Field label="Fitness expiry" type="date" value={f.fitnessExpiry ?? ""} onChange={(e: any) => set("fitnessExpiry", e.target.value)} />
      <div className="space-y-1"><Label>Status</Label><Select value={f.status ?? "available"} onValueChange={(v) => set("status", v)}>
        <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
          {["available", "on_trip", "maintenance", "inactive"].map((s) => <SelectItem key={s} value={s}>{statusTa[s]} / {s}</SelectItem>)}
        </SelectContent></Select></div>
    </div>
    <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button>
      <Button onClick={() => onSave(f)}>Save / சேமி</Button></div>
  </DialogContent></Dialog>;
}
function TripForm({ initial, vehicles, onClose, onSave }: any) {
  const [f, setF] = useState<any>({ status: "planned", vehicleId: initial.vehicleId ?? vehicles[0]?.id, ...initial,
    itemsText: (initial.items ?? []).map((i: any) => `${i.product || ""},${i.boxes || ""},${i.kg || ""}`).join("\n") });
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  const charges: Array<[string, string]> = [["freightCharge", "Freight ₹"], ["hireCharge", "Hire charge ₹"],
    ["loadingCharge", "Loading labour ₹"], ["unloadingCharge", "Unloading labour ₹"], ["iceCharge", "Ice ₹"],
    ["boxCharge", "Box ₹"], ["driverAdvance", "Driver advance ₹"], ["tollCharge", "Toll ₹"], ["fuelCharge", "Fuel ₹"], ["otherCharge", "Other ₹"]];
  return <Dialog open onOpenChange={onClose}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
    <DialogHeader><DialogTitle>{initial.id ? "Edit Load Trip" : "New Load Trip / புதிய லோடு"}</DialogTitle></DialogHeader>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1"><Label>Vehicle / வாகனம்</Label><Select value={String(f.vehicleId ?? "")} onValueChange={(v) => set("vehicleId", Number(v))}>
        <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
          {vehicles.map((v: any) => <SelectItem key={v.id} value={String(v.id)}>{v.vehicleNo}</SelectItem>)}</SelectContent></Select></div>
      <Field label="Date/time" type="datetime-local" value={f.tripDate ? String(f.tripDate).slice(0, 16) : ""} onChange={(e: any) => set("tripDate", e.target.value)} />
      <Field label="From place/supplier/market" value={f.fromPlace ?? ""} onChange={(e: any) => set("fromPlace", e.target.value)} />
      <Field label="To branch/customer/place" value={f.toPlace ?? ""} onChange={(e: any) => set("toPlace", e.target.value)} />
      <Field label="Driver name" value={f.driverName ?? ""} onChange={(e: any) => set("driverName", e.target.value)} />
      <Field label="Driver mobile" value={f.driverMobile ?? ""} onChange={(e: any) => set("driverMobile", e.target.value)} />
      <div className="space-y-1 sm:col-span-2"><Label>Load items (one per line: fish, boxes, kg)</Label>
        <textarea className="w-full rounded-md border p-2 text-sm" rows={3} value={f.itemsText}
          placeholder={"மத்தி Sardine, 40, 800"} onChange={(e) => set("itemsText", e.target.value)} /></div>
      {charges.map(([k, label]) => <Field key={k} label={label} type="number" value={f[k] ?? ""} onChange={(e: any) => set(k, Number(e.target.value))} />)}
      <Field label="Linked purchase ID (optional)" type="number" value={f.purchaseId ?? ""} onChange={(e: any) => set("purchaseId", e.target.value)} />
      <Field label="Sale bill no (optional)" value={f.saleBillNo ?? ""} onChange={(e: any) => set("saleBillNo", e.target.value)} />
      <div className="space-y-1"><Label>Status</Label><Select value={f.status} onValueChange={(v) => set("status", v)}>
        <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
          {["planned", "loaded", "in_transit", "delivered", "cancelled"].map((s) => <SelectItem key={s} value={s}>{statusTa[s]} / {s}</SelectItem>)}
        </SelectContent></Select></div>
      <Field label="Notes" value={f.notes ?? ""} onChange={(e: any) => set("notes", e.target.value)} />
    </div>
    <p className="text-xs text-muted-foreground">If linked to a purchase, transport already deducted there won't be expensed again — only Pay creates the Transport expense.</p>
    <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button>
      <Button onClick={() => onSave({ ...f, items: String(f.itemsText || "").split("\n").filter(Boolean).map((line: string) => {
        const [product, boxes, kg] = line.split(",").map((x) => x.trim());
        return { product, boxes: Number(boxes) || undefined, kg: Number(kg) || undefined };
      }) })}>Save / சேமி</Button></div>
  </DialogContent></Dialog>;
}
function SimpleForm({ title, initial, vehicles, fields, onClose, onSave }: any) {
  const [f, setF] = useState<any>({ vehicleId: initial.vehicleId ?? vehicles[0]?.id, date: istToday() });
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  return <Dialog open onOpenChange={onClose}><DialogContent>
    <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
    <div className="grid gap-3">
      <div className="space-y-1"><Label>Vehicle / வாகனம்</Label><Select value={String(f.vehicleId ?? "")} onValueChange={(v) => set("vehicleId", Number(v))}>
        <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
          {vehicles.map((v: any) => <SelectItem key={v.id} value={String(v.id)}>{v.vehicleNo}</SelectItem>)}</SelectContent></Select></div>
      {fields.map(([k, label, type]: any) => <Field key={k} label={label} type={type} value={f[k] ?? ""}
        onChange={(e: any) => set(k, type === "number" ? Number(e.target.value) : e.target.value)} />)}
      <p className="text-xs text-muted-foreground">Creates an expense once (Fuel / Vehicle Maintenance) for Profit &amp; Loss.</p>
    </div>
    <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button>
      <Button onClick={() => onSave(f)}>Save / சேமி</Button></div>
  </DialogContent></Dialog>;
}
