import { useThemeMode } from "../lib/theme";

// The root layout decides where to go (language → sign-in → verify email →
// app) once Firebase knows who is signed in. This screen just sits under the
// splash until then.
export default function Index() {
  useThemeMode();
  return null;
}
