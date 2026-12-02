import axios from "axios";
import { useQuery } from "@tanstack/react-query";
import { API } from "@/lib/api";
import { cachePlans, getCachedPlans } from "@/lib/offlineStore";

export default function usePlans() {
  return useQuery({
    queryKey: ["plans"],
    queryFn: async () => {
      try {
        const { data } = await axios.get(`${API}/plans`, { withCredentials: true });
        await cachePlans(data);
        return data;
      } catch (error) {
        if (error?.response) throw error;
        const cached = await getCachedPlans();
        if (cached) return { ...cached, offline_cached: true };
        throw error;
      }
    },
    retry: 1,
  });
}
