// The review desk (necropolis-kit, branch review-desk): one workspace over the same engine,
// models and plugins as the three form apps.
import "../../../core/ui/style.css";
import "./desk.css";
import { startDesk } from "./desk.ts";
import { FORMS } from "./forms.ts";

startDesk(document.getElementById("desk")!, FORMS);
