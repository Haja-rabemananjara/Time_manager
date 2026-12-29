// Page Microsoft sends the sign-in popup back to: it hands the answer to the
// login page, then the popup closes.
import { broadcastResponseToMainFrame } from "@azure/msal-browser/redirect-bridge";

broadcastResponseToMainFrame().catch(() => window.close());
