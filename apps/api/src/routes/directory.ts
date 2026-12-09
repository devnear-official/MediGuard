import { Router } from "express";
import { handler } from "../middleware";
import { ORG_TYPES, Organization } from "../models/platform";
import { badRequest, notFound } from "../lib/errors";
import { isObjectId } from "../services/access";

/** Public directory of active organisations. Opening hours are only exposed once the Super Admin verified them. */
const pub = (o: any, distanceM?: number) => ({
  id: String(o._id), type: o.type, name: o.name, address: o.address ?? null, division: o.division ?? null, district: o.district ?? null,
  phone: o.phone ?? null, website: o.website ?? null, services: o.services ?? [], emergency24h: !!o.emergency24h,
  openingHours: o.hoursVerified ? o.openingHours ?? null : null,
  location: o.location?.coordinates?.length ? { lng: o.location.coordinates[0], lat: o.location.coordinates[1] } : null,
  ...(distanceM != null ? { distanceKm: Math.round(distanceM / 100) / 10 } : {}),
});

export function directoryRoutes() {
  const r = Router();
  r.get("/organizations", handler(async (req, res) => {
    const q = req.query;
    const match: Record<string, unknown> = { status: "active" };
    if (typeof q.type === "string" && (ORG_TYPES as readonly string[]).includes(q.type)) match.type = q.type;
    if (typeof q.district === "string" && q.district) match.district = q.district.slice(0, 60);
    if (q.emergency === "1") match.emergency24h = true;
    if (typeof q.q === "string" && q.q.trim()) match.$text = { $search: q.q.trim().slice(0, 100) };
    const limit = Math.min(50, Math.max(1, Number(q.limit) || 20));
    const lat = Number(q.lat), lng = Number(q.lng);
    if (q.lat !== undefined || q.lng !== undefined) {
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw badRequest("Invalid coordinates");
      const km = Math.min(100, Math.max(1, Number(q.radiusKm) || 10));
      const { $text, ...rest } = match as any;
      const rows = await Organization.aggregate([
        { $geoNear: { near: { type: "Point", coordinates: [lng, lat] }, distanceField: "dist", maxDistance: km * 1000, spherical: true, query: rest } },
        { $limit: limit },
      ]);
      return void res.json({ items: rows.map((o) => pub(o, o.dist)), total: rows.length });
    }
    const page = Math.max(1, Number(q.page) || 1);
    const [items, total] = await Promise.all([Organization.find(match).sort({ name: 1 }).skip((page - 1) * limit).limit(limit).lean(), Organization.countDocuments(match)]);
    res.json({ items: items.map((o) => pub(o)), total, page, limit });
  }));
  r.get("/organizations/:id", handler(async (req, res) => {
    if (!isObjectId(String(req.params.id))) throw notFound();
    const o = await Organization.findOne({ _id: req.params.id, status: "active" }).lean();
    if (!o) throw notFound();
    res.json({ item: pub(o) });
  }));
  return r;
}
