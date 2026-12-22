import type { FC } from "hono/jsx";
import type { Shop } from "../contract.ts";
import { Page } from "../ui/layout.tsx";

export const SignInPage: FC<{ shop: Shop; problem?: string }> = ({ shop, problem }) => (
  <Page title="Sign in" shop={shop} demo={false} side="owner" onPaint>
    <div class="o-hero o-gate">
      <div class="wrap">
        <div class="o-card">
          <h1>Workshop door</h1>
          <p>The bookings are for the shop only.</p>
          {problem && (
            <p class="notice bad" role="alert" id="problem">
              {problem}
            </p>
          )}
          <form method="post" action="/owner/sign-in" class="o-form">
            <p class="field">
              <label for="password">Password</label>
              <input
                id="password"
                name="password"
                type="password"
                autocomplete="current-password"
                aria-describedby={problem ? "problem" : undefined}
                required
              />
            </p>
            <button type="submit" class="button">
              Sign in
            </button>
          </form>
        </div>
      </div>
    </div>
  </Page>
);
