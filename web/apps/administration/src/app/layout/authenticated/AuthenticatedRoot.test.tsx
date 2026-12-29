import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TextDecoder, TextEncoder } from "util";

(globalThis as typeof globalThis & { TextEncoder: typeof TextEncoder; TextDecoder: typeof TextDecoder }).TextEncoder =
  TextEncoder;
(globalThis as typeof globalThis & { TextEncoder: typeof TextEncoder; TextDecoder: typeof TextDecoder }).TextDecoder =
  TextDecoder;

const mockMfaStatus = jest.fn();

jest.mock("@/api", () => ({
  useGetMfaStatusQuery: () => mockMfaStatus(),
  useGetProfileQuery: () => ({
    data: null,
  }),
  useGetTreeForCurrentUserQuery: () => ({
    data: {
      id: 1,
      name: "Festival",
      privileges_at_node: ["node_administration"],
      computed_forbidden_objects_at_node: [],
      parent_ids: [],
      children: [
        {
          id: 42,
          name: "Bar 1",
          parent: 1,
          event_node_id: 1,
          privileges_at_node: ["node_administration"],
          computed_forbidden_objects_at_node: [],
          parent_ids: [1],
          children: [],
        },
      ],
    },
    isLoading: false,
    error: null,
  }),
  useLogoutMutation: () => [
    () => ({
      unwrap: () => Promise.resolve(),
    }),
  ],
}));

jest.mock("@/api/nodes", () => ({
  useTreeForCurrentUser: () => require("@/api").useGetTreeForCurrentUserQuery().data,
  findNode: (id: number, root: { id: number; children: { id: number }[] }) =>
    root.id === id ? root : root.children.find((child) => child.id === id),
}));

jest.mock("@/api/common", () => ({
  config: {
    testMode: false,
    testModeMessage: "",
  },
}));

jest.mock("@/components", () => {
  const React = require("react");

  return {
    AppBar: ({ children, open }: { children: unknown; open: boolean }) => (
      <div data-testid="app-bar" data-open={open}>
        {children}
      </div>
    ),
    DrawerHeader: ({ children }: { children: unknown }) => <div data-testid="drawer-header">{children}</div>,
    Main: ({ children, open }: { children: unknown; open: boolean }) => <main data-open={open}>{children}</main>,
    LanguageSelect: () => <div data-testid="language-select" />,
  };
});

jest.mock("@/store", () => ({
  selectCurrentUser: "selectCurrentUser",
  useAppDispatch: () => jest.fn(),
  useAppSelector: () => ({
    login: "admin",
    node_id: 42,
  }),
}));

jest.mock("@stustapay/components", () => ({
  Loading: () => <div>loading</div>,
  TestModeDisclaimer: () => null,
}));

const mockChangeLanguage = jest.fn();

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "de-DE", changeLanguage: mockChangeLanguage },
  }),
}));

jest.mock("./navigation-tree", () => {
  const { Link } = require("react-router-dom");
  return { NavigationTree: () => <Link to="/node/1/products">navigation-tree</Link> };
});

const { MemoryRouter, Route, Routes } = require("react-router-dom");
const { AuthenticatedRoot } = require("./AuthenticatedRoot");

describe("AuthenticatedRoot", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockChangeLanguage.mockClear();
    mockMfaStatus.mockReturnValue({ data: { enabled: true } });
  });

  beforeAll(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: jest.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: jest.fn(),
        removeListener: jest.fn(),
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        dispatchEvent: jest.fn(),
      })),
    });
  });

  test("opens the user's workspace overview on the portal landing route", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route element={<AuthenticatedRoot />}>
            <Route path="/" element={<div>Landing</div>} />
            <Route path="/node/42" element={<div>Workspace overview</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText("Workspace overview")).toBeTruthy();
  });

  test("renders a help shortcut that preserves the current node context", () => {
    render(
      <MemoryRouter initialEntries={["/node/42/products"]}>
        <Routes>
          <Route element={<AuthenticatedRoot />}>
            <Route path="*" element={<div>Outlet</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "portal.closeNavigation" }));
    expect(screen.getByRole("link", { name: "help.open" }).getAttribute("href")).toBe("/help?nodeId=42");
  });

  test("renders the current node path in the header", () => {
    render(
      <MemoryRouter initialEntries={["/node/42/products"]}>
        <Routes>
          <Route element={<AuthenticatedRoot />}>
            <Route path="*" element={<div>Outlet</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.queryByText("TeamFestlichPay")).toBeNull();
    expect(screen.getByText("Festival")).toBeTruthy();
    expect(screen.getByText("Bar 1").closest("[aria-current]")?.getAttribute("aria-current")).toBe("location");
    expect(screen.getByRole("link", { name: "auth.profile" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "logout" })).toBeTruthy();
  });

  const renderLayout = () =>
    render(
      <MemoryRouter initialEntries={["/node/42/products"]}>
        <Routes>
          <Route element={<AuthenticatedRoot />}>
            <Route path="*" element={<div>Outlet</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

  test("shows unenrolled admin users an MFA setup reminder above their workspace", () => {
    mockMfaStatus.mockReturnValue({ data: { enabled: false } });
    renderLayout();
    expect(screen.getByRole("alert").textContent).toContain("auth.mfa.reminderText");
    expect(screen.getByRole("link", { name: "auth.mfa.setup" }).getAttribute("href")).toBe("/profile");
  });

  test("resizes by keyboard, limits the width, and restores the saved preference", () => {
    const view = renderLayout();
    const handle = screen.getByRole("separator", { name: "auth.resizeSidebar" });
    fireEvent.keyDown(handle, { key: "ArrowRight", shiftKey: true });
    expect(handle.getAttribute("aria-valuenow")).toBe("330");
    expect(window.localStorage.getItem("administration.sidebarWidth")).toBe("330");
    view.unmount();
    renderLayout();
    const restored = screen.getByRole("separator", { name: "auth.resizeSidebar" });
    expect(restored.getAttribute("aria-valuenow")).toBe("330");
    fireEvent.keyDown(restored, { key: "Home" });
    fireEvent.keyDown(restored, { key: "ArrowLeft" });
    expect(restored.getAttribute("aria-valuenow")).toBe("220");
    fireEvent.keyDown(restored, { key: "End" });
    fireEvent.keyDown(restored, { key: "ArrowRight" });
    expect(restored.getAttribute("aria-valuenow")).toBe(restored.getAttribute("aria-valuemax"));
    fireEvent.doubleClick(restored);
    expect(restored.getAttribute("aria-valuenow")).toBe("280");
  });

  test("drags the sidebar edge and stops resizing when pointer capture is lost", () => {
    // JSDOM does not implement pointer events or pointer capture.
    window.PointerEvent = MouseEvent as typeof PointerEvent;
    renderLayout();
    const handle = screen.getByRole("separator", { name: "auth.resizeSidebar" });
    handle.setPointerCapture = jest.fn();
    fireEvent.pointerDown(handle, { button: 0, clientX: 280 });
    fireEvent.pointerMove(handle, { clientX: 380 });
    expect(handle.getAttribute("aria-valuenow")).toBe("380");
    fireEvent.lostPointerCapture(handle);
    fireEvent.pointerMove(handle, { clientX: 480 });
    expect(handle.getAttribute("aria-valuenow")).toBe("380");
  });

  test("uses a dismissible mobile overlay without shifting content and closes it on navigation", async () => {
    const desktopWidth = window.innerWidth;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    window.localStorage.setItem("administration.sidebarWidth", "450");
    const matchMedia = jest.spyOn(window, "matchMedia");
    matchMedia.mockImplementation((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    }));
    renderLayout();
    expect(window.localStorage.getItem("administration.sidebarWidth")).toBe("450");
    expect(screen.getByText("Festival")).toBeTruthy();
    expect(screen.getByText("Bar 1").closest("[aria-current]")).toBeTruthy();
    expect(screen.getByRole("button", { name: "navigation.switchWorkspace" })).toBeTruthy();
    expect(screen.queryByTestId("language-select")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "actions" }));
    expect(screen.getByRole("menuitem", { name: "help.open" }).getAttribute("href")).toBe("/help?nodeId=42");
    expect(screen.getByRole("menuitem", { name: "auth.profile" }).getAttribute("href")).toBe("/profile");
    expect(screen.getByRole("menuitem", { name: "logout" })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "languages.en" }));
    expect(mockChangeLanguage).toHaveBeenCalledWith("en-US");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(screen.getByRole("button", { name: "actions" }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("navigation-tree")).toBeNull();
    expect(screen.getByRole("main").getAttribute("data-open")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "portal.openNavigation" }));
    expect(screen.queryByRole("separator", { name: "auth.resizeSidebar" })).toBeNull();
    expect(screen.getByTestId("app-bar").getAttribute("data-open")).toBe("false");
    fireEvent.keyDown(screen.getByText("navigation-tree"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByText("navigation-tree")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "portal.openNavigation" }));
    fireEvent.click(screen.getByText("navigation-tree"));
    await waitFor(() => expect(screen.queryByText("navigation-tree")).toBeNull());
    expect(window.localStorage.getItem("administration.sidebarWidth")).toBe("450");
    Object.defineProperty(window, "innerWidth", { configurable: true, value: desktopWidth });
    matchMedia.mockRestore();
  });
});
