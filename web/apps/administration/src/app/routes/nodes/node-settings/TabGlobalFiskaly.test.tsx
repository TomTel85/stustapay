import * as React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const mockedLoad = jest.fn();
jest.mock("@/api", () => ({ useGetFiskalyManagementQuery: () => mockedLoad() }));
jest.mock("@/api/common", () => ({ config: { adminApiBaseUrl: "/api" } }));
jest.mock("@/store", () => ({ selectAuthToken: jest.fn(), useAppSelector: () => "token" }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@stustapay/components", () => ({ Loading: () => <span>Loading</span> }));
const { TabGlobalFiskaly } = require("./TabGlobalFiskaly");

describe("global Fiskaly settings", () => {
  const refetch = jest.fn();
  beforeEach(() => {
    jest.clearAllMocks();
    mockedLoad.mockReturnValue({
      data: [
        { environment: "TEST", group_id: "group", source: "database", editable: true },
        { environment: "LIVE", group_id: null, source: "none", editable: false },
      ],
      refetch,
    });
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ environment: "TEST" }) });
  });

  test("tests saved credentials and disables unavailable configuration", async () => {
    render(<TabGlobalFiskaly />);
    const buttons = screen.getAllByRole("button", { name: "settings.fiskaly.test" });
    expect((buttons[1] as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(buttons[0]);
    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/fiskaly/management/TEST/test",
        expect.objectContaining({ body: "null" })
      )
    );
    expect(await screen.findByText("settings.fiskaly.success")).not.toBeNull();
  });

  test("requires both credentials and clears them after saving", async () => {
    render(<TabGlobalFiskaly />);
    const key = screen.getAllByLabelText("settings.fiskaly.apiKey")[0] as HTMLInputElement;
    const secret = screen.getAllByLabelText("settings.fiskaly.apiSecret")[0] as HTMLInputElement;
    const save = screen.getAllByRole("button", { name: "save" })[0];
    fireEvent.change(key, { target: { value: "key" } });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(secret, { target: { value: "secret" } });
    fireEvent.click(save);
    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/fiskaly/management/TEST",
        expect.objectContaining({
          method: "PUT",
          body: JSON.stringify({ group_id: "group", api_key: "key", api_secret: "secret" }),
        })
      )
    );
    await waitFor(() => expect(key.value).toBe(""));
    expect(secret.value).toBe("");
    expect(refetch).toHaveBeenCalled();
  });

  test("does not display server error details", async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: false });
    render(<TabGlobalFiskaly />);
    fireEvent.click(screen.getAllByRole("button", { name: "settings.fiskaly.test" })[0]);
    expect(await screen.findByText("settings.fiskaly.error")).not.toBeNull();
  });
});
