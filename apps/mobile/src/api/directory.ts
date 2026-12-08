import type { BloodDonorInput, BloodGroup, BloodRequestInput, FacilityType } from "@medibox/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { unwrap } from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { useUserId } from "@/stores/auth";


export function useNearbyHospitals(coords: { latitude: number; longitude: number } | undefined, radiusKm: number, type: FacilityType | null) {
  return useQuery({
    queryKey: ["hospitals", coords?.latitude.toFixed(3), coords?.longitude.toFixed(3), radiusKm, type],
    enabled: !!coords,
    queryFn: async () =>
      unwrap(await supabase.rpc("nearby_hospitals", { p_lat: coords!.latitude, p_lng: coords!.longitude, p_radius_km: radiusKm, p_type: type ?? undefined })),
  });
}

export function useHospitalsByDistrict(district: string, type: FacilityType | null) {
  return useQuery({
    queryKey: ["hospitalsDistrict", district, type],
    enabled: district.trim().length >= 2,
    queryFn: async () => {
      let q = supabase.from("hospitals").select("*").ilike("district", district.trim()).eq("is_active", true);
      if (type) q = q.eq("facility_type", type);
      return unwrap(await q.order("name_en").limit(100));
    },
  });
}

export function useNearbyPharmacies(coords: { latitude: number; longitude: number } | undefined, radiusKm: number, open247: boolean) {
  return useQuery({
    queryKey: ["pharmacies", coords?.latitude.toFixed(3), coords?.longitude.toFixed(3), radiusKm, open247],
    enabled: !!coords,
    queryFn: async () =>
      unwrap(await supabase.rpc("nearby_pharmacies", { p_lat: coords!.latitude, p_lng: coords!.longitude, p_radius_km: radiusKm, p_open_24_7: open247 })),
  });
}

export function useMedicineSearch(q: string) {
  return useQuery({
    queryKey: ["medsearch", q.trim().toLowerCase()],
    enabled: q.trim().length >= 2,
    staleTime: 10 * 60_000,
    queryFn: async () => unwrap(await supabase.rpc("search_medicines", { p_query: q.trim(), p_limit: 25 })),
  });
}

export function useCatalogItem(id: string | undefined) {
  return useQuery({
    queryKey: ["catalog", id],
    enabled: !!id,
    queryFn: async () =>
      unwrap(await supabase.from("medicine_catalog").select("*, medicine_prices(*)").eq("id", id!)
        .order("effective_date", { referencedTable: "medicine_prices", ascending: false }).single()),
  });
}

// ---------------------------------------------------------------- blood donors
export function useDonorSearch(params: { group: BloodGroup | null; district: string; compatible: boolean; coords?: { latitude: number; longitude: number } }) {
  return useQuery({
    queryKey: ["donors", params.group, params.district, params.compatible, params.coords?.latitude.toFixed(2)],
    enabled: !!params.group,
    queryFn: async () =>
      unwrap(await supabase.rpc("search_blood_donors", {
        p_group: params.group!,
        p_district: params.district.trim() || undefined,
        p_lat: params.coords?.latitude,
        p_lng: params.coords?.longitude,
        p_include_compatible: params.compatible,
      })),
  });
}

export function useRevealDonor() {
  return useMutation({
    mutationFn: async (donorId: string) =>
      unwrap(await supabase.rpc("reveal_donor_contact", { p_donor: donorId })) as unknown as { phone: string | null; donor_notified: boolean },
  });
}

export function useMyDonorProfile() {
  const userId = useUserId();
  return useQuery({
    queryKey: ["myDonor", userId],
    enabled: !!userId,
    queryFn: async () => unwrap(await supabase.from("blood_donors").select("*").eq("user_id", userId!).maybeSingle()),
  });
}

export function useSaveDonor() {
  const qc = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async ({ values, coords }: { values: BloodDonorInput; coords?: { latitude: number; longitude: number } }) => {
      const row = {
        user_id: userId!, blood_group: values.blood_group, district: values.district, upazila: values.upazila ?? null,
        phone: values.phone, share_phone: values.share_phone, is_available: values.is_available,
        last_donation_date: values.last_donation_date ?? null,
        // Coarse location only (~1 km) — never the exact position.
        approx_latitude: coords ? Math.round(coords.latitude * 100) / 100 : null,
        approx_longitude: coords ? Math.round(coords.longitude * 100) / 100 : null,
      };
      unwrap(await supabase.from("blood_donors").upsert(row, { onConflict: "user_id" }));
      await supabase.from("consents").insert({ user_id: userId!, consent_type: "blood_donor_listing", version: "1" });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["myDonor"] }),
  });
}

export function useDeleteDonor() {
  const qc = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async () => unwrap(await supabase.from("blood_donors").delete().eq("user_id", userId!)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["myDonor"] }),
  });
}

export function useBloodRequests() {
  return useQuery({
    queryKey: ["bloodRequests"],
    queryFn: async () =>
      unwrap(await supabase.from("blood_requests").select("*").eq("status", "open").gte("needed_by", new Date(Date.now() - 86_400_000).toISOString())
        .order("needed_by").limit(50)),
  });
}

export function useCreateBloodRequest() {
  const qc = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async (v: BloodRequestInput) =>
      unwrap(await supabase.from("blood_requests").insert({ ...v, requester_id: userId!, patient_note: v.patient_note ?? null }).select().single()),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["bloodRequests"] }),
  });
}

export function useUpdateBloodRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; status: "fulfilled" | "cancelled" }) =>
      unwrap(await supabase.from("blood_requests").update({ status: v.status }).eq("id", v.id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["bloodRequests"] }),
  });
}
