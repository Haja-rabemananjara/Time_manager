import { useNativeNotifications } from "./use-native-notifications";
import { pageModeActive } from "./use-push";

/**
 * Mounted on every signed-in page: when push is replaced by system
 * notifications while the app is open, they must keep coming wherever the
 * person is, not only on the page where they switched them on.
 */
export function NativeNotifications() {
  useNativeNotifications(pageModeActive());
  return null;
}
