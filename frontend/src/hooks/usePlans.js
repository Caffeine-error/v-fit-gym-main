import axios from "axios";
import { useQuery } from "@tanstack/react-query";
import { API } from "@/lib/api";

export default function usePlans() {
  return useQuery({
    queryKey: ["plans"],
    queryFn: async () => {
      const { data } = await axios.get(`${API}/plans`, { withCredentials: true });
      return data;
    },
    retry: 1,
  });
}
