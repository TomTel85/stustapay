/* Browser controls for the local top-up fixture. */
window.SumUpCard = {
  mount(options) {
    let config = options;
    const root = document.getElementById(config.id);
    const panel = document.createElement("section");
    panel.setAttribute("aria-label", "SumUp simulator");
    root.replaceChildren(panel);

    function show(title, actions) {
      const heading = document.createElement("h3");
      heading.textContent = title;
      panel.replaceChildren(heading);
      for (const [label, action] of actions) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        button.style.margin = "0.25rem";
        button.addEventListener("click", action);
        panel.append(button);
      }
    }

    async function finish(status, redirect = false) {
      const buttons = panel.querySelectorAll("button");
      buttons.forEach((button) => { button.disabled = true; });
      try {
        const response = await fetch(`/_topup_qa/${config.checkoutId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        });
        if (!response.ok) {
          throw new Error(`Simulator returned HTTP ${response.status}`);
        }
        if (redirect) {
          const result = await response.json();
          window.location.assign(result.redirect_url);
          return;
        }
        config.onResponse?.(status === "PAID" ? "success" : "error");
      } catch (error) {
        show(`Simulator error: ${error.message}`, [["Retry test result", () => finish(status, redirect)]]);
      }
    }

    show("SumUp simulator · no card details needed", [
      ["Approve payment", () => finish("PAID")],
      ["Decline payment", () => finish("FAILED")],
      ["Require 3D Secure", () => {
        config.onResponse?.("auth-screen");
        show("Test 3D Secure challenge", [
          ["Confirm authentication", () => finish("PAID", true)],
          ["Fail authentication", () => finish("FAILED", true)],
        ]);
      }],
      ["Leave payment pending", () => {
        config.onResponse?.("sent");
        show("Test payment is pending", [
          ["Approve payment", () => finish("PAID")],
          ["Decline payment", () => finish("FAILED")],
        ]);
      }],
    ]);
    return {
      update(nextOptions) { config = nextOptions; },
      unmount() { root.replaceChildren(); },
    };
  },
};
