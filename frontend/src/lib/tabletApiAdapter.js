import axios, { AxiosError } from "axios";
import { handleTabletApi, isTabletLocalMode } from "@/lib/tabletDatabase";

export function installTabletApiAdapter() {
  if (!isTabletLocalMode()) return;
  axios.defaults.adapter = async (config) => {
    try {
      const data = await handleTabletApi(config);
      return { data, status: 200, statusText: "OK", headers: {}, config, request: null };
    } catch (error) {
      const status = Number(error.status || 500);
      const response = { data: { detail: error.message || "Local database request failed." }, status, statusText: "Error", headers: {}, config, request: null };
      throw new AxiosError(error.message || "Local database request failed.", status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST, config, null, response);
    }
  };
}

installTabletApiAdapter();
