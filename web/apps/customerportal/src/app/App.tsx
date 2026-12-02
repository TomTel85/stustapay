import * as React from "react";
import { createTheme, ThemeProvider, CssBaseline } from "@mui/material";
import { Router } from "./Router";
import { ToastContainer } from "react-toastify";
import {
  forceLogout,
  shouldResetPersistedPortalAuth,
  store,
} from "@/store";
import { Loading } from "@stustapay/components";
import { api } from "@/api";
import { config, fetchConfig } from "@/api/common";
import { CurrencyProvider } from "@stustapay/framework";
import { ConfigLoadErrorPage } from "./ConfigLoadErrorPage";
import { CurrencyIdentifier } from "@stustapay/models";

function getMobileCheckoutReturnUrl(): string | null {
  if (window.location.pathname !== "/topup") {
    return null;
  }
  const orderUuid = new URLSearchParams(window.location.search).get("order_uuid");
  if (!orderUuid || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(orderUuid)) {
    return null;
  }
  try {
    if (window.sessionStorage.getItem("stustapay:mobile-checkout") === orderUuid) {
      return `teamfestlichpay://checkout?order_uuid=${orderUuid}`;
    }
  } catch {
    // The browser may disable access to session storage.
  }
  return null;
}

function MobileCheckoutReturn({ url }: { url: string }) {
  const attemptedReturn = React.useRef(false);
  React.useEffect(() => {
    if (!attemptedReturn.current) {
      attemptedReturn.current = true;
      window.location.replace(url);
    }
  }, [url]);

  return (
    <main>
      <p>Der Zahlungsstatus wird in der App geprüft.</p>
      <a href={url}>Zurück zur App</a>
    </main>
  );
}

export function App() {
  const mobileReturnUrl = getMobileCheckoutReturnUrl();
  return mobileReturnUrl ? <MobileCheckoutReturn url={mobileReturnUrl} /> : <CustomerPortalApp />;
}

function CustomerPortalApp() {
  const [state, setState] = React.useState<"loading" | "loaded" | "error">("loading");
  const themeMode = "light";

  const theme = React.useMemo(
    () =>
      createTheme({
        palette: {
          mode: themeMode,
        },
      }),
    [themeMode]
  );

  React.useEffect(() => {
    const init = async () => {
      await fetchConfig();
      const currentState = store.getState();
      if (
        shouldResetPersistedPortalAuth(
          currentState.auth.token,
          currentState.auth.portalNodeId,
          config.apiConfig.node_id
        )
      ) {
        store.dispatch(forceLogout());
        store.dispatch(api.util.resetApiState());
      }
    };
    init()
      .then(() => {
        setState("loaded");
      })
      .catch(() => {
        setState("error");
      });
  }, []);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <ToastContainer position="top-right" autoClose={4000} pauseOnFocusLoss={false} theme={themeMode} />
      {state === "loading" ? (
        <Loading />
      ) : state === "error" ? (
        <ConfigLoadErrorPage />
      ) : (
        <CurrencyProvider currencyIdentifier={config.apiConfig.currency_identifier as CurrencyIdentifier}>
          <Router />
        </CurrencyProvider>
      )}
    </ThemeProvider>
  );
}

export default App;
