import { lazy } from "react";
import {
  LayoutDashboard,
  GraduationCap,
  Languages,
  NotebookPen,
  ChartNoAxesCombined,
  Trophy,
  Coffee,
} from "lucide-react";
import { ScheduleIcon } from "./icons.jsx";

export const modules = [
  {
    id: "flow",
    name: "Flow",
    icon: LayoutDashboard,
    path: "flow/",
    Component: lazy(() => import("./views/Flow.jsx")),
  },
  {
    id: "routine",
    name: "Planner",
    icon: ScheduleIcon,
    path: "routine/",
    Component: lazy(() => import("./views/Routine.jsx")),
  },
  {
    id: "edu",
    name: "Edu",
    icon: GraduationCap,
    path: "edu/",
    Component: lazy(() => import("./views/Edu.jsx")),
  },
  {
    id: "lingo",
    name: "Lingo",
    icon: Languages,
    path: "lingo/",
    Component: lazy(() => import("./views/Lingo.jsx")),
  },
  {
    id: "mindfold",
    name: "Mindfold",
    icon: NotebookPen,
    path: "mindfold/",
    Component: lazy(() => import("./views/Mindfold.jsx")),
  },
  {
    id: "stock",
    name: "Stock",
    icon: ChartNoAxesCombined,
    path: "stock/",
    Component: lazy(() => import("./views/Stock.jsx")),
  },
  {
    id: "contents",
    name: "Contents",
    icon: Trophy,
    path: "contents/",
    Component: lazy(() => import("../contents/Contents.jsx")),
  },
  {
    id: "cafe",
    name: "Cafe",
    icon: Coffee,
    path: "cafe/",
    Component: lazy(() => import("../cafe/Cafe.jsx")),
  },
];
