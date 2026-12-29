import * as React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Form, Formik } from "formik";
import { TerminalForm } from "./TerminalForm";

jest.mock("@/hooks", () => ({
  useCurrentNode: () => ({
    currentNode: {
      id: 1,
    },
  }),
}));

jest.mock("@/api", () => ({
  useListEntryAreasQuery: () => ({
    entryAreas: [],
  }),
  selectEntryAreaAll: () => [],
  useListUserRolesQuery: () => ({ data: undefined }),
  useListCashRegistersAdminQuery: () => ({ data: undefined }),
  selectUserRoleAll: () => [],
  selectCashRegisterAll: () => [],
}));

jest.mock("@stustapay/components", () => ({
  Select: () => <div data-testid="entry-area-select" />,
}));

jest.mock("@stustapay/form-components", () => ({
  FormTextField: ({
    name,
    label,
    formik,
  }: {
    name: string;
    label: string;
    formik: { values: Record<string, string>; setFieldValue: (field: string, value: string) => void };
  }) => (
    <input
      aria-label={label}
      value={formik.values[name] ?? ""}
      onChange={(event) => formik.setFieldValue(name, event.target.value)}
    />
  ),
  FormSelect: ({
    name,
    label,
    options,
    formik,
  }: {
    name: string;
    label: string;
    options: string[];
    formik: { values: Record<string, string>; setFieldValue: (field: string, value: string) => void };
  }) => (
    <select
      aria-label={label}
      value={formik.values[name] ?? ""}
      onChange={(event) => formik.setFieldValue(name, event.target.value)}
    >
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  ),
  FormCheckbox: ({
    name,
    label,
    disabled,
    formik,
  }: {
    name: string;
    label: string;
    disabled?: boolean;
    formik: { values: Record<string, boolean>; setFieldValue: (field: string, value: boolean) => void };
  }) => (
    <input
      type="checkbox"
      aria-label={label}
      checked={formik.values[name] ?? false}
      disabled={disabled}
      onChange={(event) => formik.setFieldValue(name, event.target.checked)}
    />
  ),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

describe("TerminalForm", () => {
  const renderForm = (initialValues: {
    name: string;
    description: string | null;
    mode: "till" | "entry" | "exit";
    entry_area_id: number | null;
    self_service: boolean;
    app_display_mode: "day" | "night" | null;
    cash_drawer_enabled?: boolean | null;
    login_mode?: "personal" | "device";
    device_role_id?: number | null;
    device_cash_register_id?: number | null;
  }) =>
    render(
      <Formik initialValues={initialValues} onSubmit={jest.fn()}>
        {(formik) => (
          <Form>
            <TerminalForm {...formik} />
            <output data-testid="form-values">{JSON.stringify(formik.values)}</output>
          </Form>
        )}
      </Formik>
    );

  test("enables self-service for till terminals", () => {
    renderForm({
      name: "Terminal",
      description: null,
      mode: "till",
      entry_area_id: null,
      self_service: true,
      app_display_mode: "day",
    });

    const checkbox = screen.getByLabelText("terminal.selfService") as HTMLInputElement;
    expect(checkbox.disabled).toBe(false);
    expect(checkbox.checked).toBe(true);
  });

  test("clears and disables self-service when switching away from till mode", async () => {
    renderForm({
      name: "Terminal",
      description: null,
      mode: "till",
      entry_area_id: null,
      self_service: true,
      app_display_mode: "night",
    });

    fireEvent.change(screen.getByLabelText("terminal.mode.label"), { target: { value: "entry" } });

    await waitFor(() => {
      const checkbox = screen.getByLabelText("terminal.selfService") as HTMLInputElement;
      expect(checkbox.disabled).toBe(true);
      expect(checkbox.checked).toBe(false);
      expect(screen.queryByLabelText("terminal.tapToPayEnabled")).toBeNull();
      expect(screen.queryByLabelText("terminal.appDisplayMode.label")).toBeNull();
    });
  });

  test("shows display mode selector only for self-service till terminals", () => {
    renderForm({
      name: "Terminal",
      description: null,
      mode: "till",
      entry_area_id: null,
      self_service: true,
      app_display_mode: null,
    });

    expect(screen.getByLabelText("terminal.appDisplayMode.label")).toBeTruthy();
  });

  test.each(["personal", "device"] as const)(
    "shows and updates the cash drawer setting for %s login",
    async (login_mode) => {
      renderForm({
        name: "Terminal",
        description: null,
        mode: "till",
        entry_area_id: null,
        self_service: false,
        app_display_mode: null,
        cash_drawer_enabled: null,
        login_mode,
      });
      const selector = screen.getByLabelText("terminal.cashDrawer.label");
      expect(selector.textContent).toContain("terminal.cashDrawer.localDefault");
      for (const [option, expected] of [
        ["enabled", true],
        ["disabled", false],
        ["localDefault", null],
      ] as const) {
        fireEvent.mouseDown(selector);
        fireEvent.click(screen.getByRole("option", { name: `terminal.cashDrawer.${option}` }));
        await waitFor(() => {
          expect(JSON.parse(screen.getByTestId("form-values").textContent ?? "{}").cash_drawer_enabled).toBe(expected);
        });
      }
      fireEvent.change(screen.getByLabelText("terminal.mode.label"), { target: { value: "entry" } });
      expect(screen.queryByLabelText("terminal.cashDrawer.label")).toBeNull();
    }
  );

  test("clears the cash drawer override when leaving till mode", async () => {
    renderForm({
      name: "Terminal",
      description: null,
      mode: "till",
      entry_area_id: null,
      self_service: false,
      app_display_mode: null,
      cash_drawer_enabled: true,
    });
    fireEvent.change(screen.getByLabelText("terminal.mode.label"), { target: { value: "entry" } });
    await waitFor(() => {
      expect(JSON.parse(screen.getByTestId("form-values").textContent ?? "{}").cash_drawer_enabled).toBeNull();
    });
  });

  test("switching back to personal login clears device configuration", async () => {
    renderForm({ name: "Device", description: null, mode: "till", entry_area_id: null,
      self_service: false, app_display_mode: null, login_mode: "device",
      device_role_id: 17, device_cash_register_id: 23 });
    expect(screen.getByText("terminal.deviceOperationHint")).toBeTruthy();
    fireEvent.mouseDown(screen.getByLabelText("terminal.loginMode.label"));
    fireEvent.click(screen.getByRole("option", { name: "terminal.loginMode.personal" }));
    await waitFor(() => {
      const values = JSON.parse(screen.getByTestId("form-values").textContent ?? "{}");
      expect(values.login_mode).toBe("personal");
      expect(values.device_role_id).toBeNull();
      expect(values.device_cash_register_id).toBeNull();
    });
    expect(screen.queryByText("terminal.deviceOperationHint")).toBeNull();
  });

});
