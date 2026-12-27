import { createBrowserRouter } from "react-router";
import RootLayout from "../layout/RootLayout";
import Home from "../pages/home/Home";
import AuthLayout from "../layout/AuthLayout";
import Login from "../pages/Login/Login";
import Register from "../pages/Register/Register";
import VerifyEmail from "../pages/Register/VerifyEmail";
import Appointment from "../pages/Appointment/Appointment";
import AppointmentDetails from "../pages/Appointment/AppointmentDetails";
import PrivateRoutes from "../component/PrivateRoutes/PrivateRoutes";
import RoleRoute from "../component/PrivateRoutes/RoleRoute";
import DashboardLayout from "../layout/DashboardLayout";
import Profile from "../component/Profile/Profile";
import History from "../component/History/History";
import DocDetails from "../pages/DocDetails/DocDetails";
import MakeAppointment from "../pages/MakeAppointment/MakeAppointment";
import SubmitReview from "../pages/SubmitReview/SubmitReview";
import UserDetails from "../pages/admin/UserDetails";
import Staff from "../pages/admin/Staff";
import DocList from "../pages/admin/DocList";
import Reports from "../pages/admin/Reports";
import LabTests from "../pages/admin/LabTests";
import LabHub from "../pages/admin/LabHub";
import HistoryDetails from "../component/History/HistoryDetails";
import Test from "../pages/admin/Test";
import ReportSubmit from "../pages/admin/ReportSubmit";
import ReportHistory from "../pages/admin/ReportHistory";
import Departments from "../pages/admin/Departments";
import DirectReportUpload from "../pages/admin/DirectReportUpload";
import AppointmentsOverview from "../pages/admin/AppointmentsOverview";
import AuditLog from "../pages/admin/AuditLog";
import Analytics from "../pages/admin/Analytics";
import UserReport from "../pages/UserReport.jsx/UserReport.jsx";
import RecordsLibrary from "../pages/Records/RecordsLibrary";
import MedicineHistory from "../pages/Medicines/MedicineHistory";
import Family from "../pages/Family/Family";
import Practice from "../pages/Practice/Practice";
import AssistantProfile from "../pages/Assistant/AssistantProfile";
import NotFound from "../pages/NotFound";

export const router = createBrowserRouter([
  {
    path: "/",
    Component: RootLayout,
    errorElement: <NotFound />,
    children: [
      {
        index: true,
        Component: Home,
      },
      {
        path: "/appointments",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["doctor", "patient"]}>
              <Appointment></Appointment>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
      {
        path: "/practice",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["doctor"]}>
              <Practice></Practice>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
      {
        path: "/assistant/profile",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["assistant"]}>
              <AssistantProfile></AssistantProfile>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
      {
        path: "/docList",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["admin"]}>
              <DocList></DocList>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
      {
        path: "/lab",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["admin"]}>
              <LabHub></LabHub>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
      {
        path: "/reports",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["admin", "staff"]}>
              <Reports></Reports>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
      {
        path: "/admin/lab-tests",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["admin"]}>
              <LabTests></LabTests>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
      {
        path: "/tests",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["patient"]}>
              <Test></Test>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
      {
        path: "/appointment-details/:id",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["doctor", "patient"]}>
              <AppointmentDetails></AppointmentDetails>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
      {
        path: "/doctor/:id",
        element: <DocDetails></DocDetails>,
      },
      {
        path: "/makeappointment/:id",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["patient"]}>
              <MakeAppointment></MakeAppointment>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },

      {
        path: "/user-reports",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["patient"]}>
              <UserReport></UserReport>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
      {
        path: "/admin/users",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["admin"]}>
              <UserDetails></UserDetails>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
      {
        path: "/admin/staff",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["admin"]}>
              <Staff></Staff>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
      {
        path: "/admin/departments",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["admin"]}>
              <Departments></Departments>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
      {
        path: "/admin/direct-upload",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["staff"]}>
              <DirectReportUpload></DirectReportUpload>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
      {
        path: "/admin/report-submit/:id",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["staff"]}>
              <ReportSubmit></ReportSubmit>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
      {
        path: "/admin/report-history",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["admin", "staff"]}>
              <ReportHistory></ReportHistory>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
      {
        path: "/admin/appointments",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["admin"]}>
              <AppointmentsOverview></AppointmentsOverview>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
      {
        path: "/admin/analytics",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["admin"]}>
              <Analytics></Analytics>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
      {
        path: "/admin/audit-log",
        element: (
          <PrivateRoutes>
            <RoleRoute roles={["admin"]}>
              <AuditLog></AuditLog>
            </RoleRoute>
          </PrivateRoutes>
        ),
      },
    ],
  },
  {
    path: "/auth",
    errorElement: <NotFound />,
    element: <AuthLayout></AuthLayout>,
    children: [
      {
        path: "/auth/login",
        element: <Login></Login>,
      },
      {
        path: "/auth/register",
        element: <Register></Register>,
      },
      {
        path: "/auth/verify-email",
        element: <VerifyEmail></VerifyEmail>,
      },
    ],
  },
  {
    path: "/dashboard",
    errorElement: <NotFound />,
    element: (
      <PrivateRoutes>
        <RoleRoute roles={["doctor", "patient"]}>
          <DashboardLayout></DashboardLayout>
        </RoleRoute>
      </PrivateRoutes>
    ),
    children: [
      {
        path: "",
        element: <Profile></Profile>,
      },
      {
        path: "profile",
        element: <Profile></Profile>,
      },
      {
        path: "reviews",
        element: (
          <RoleRoute roles={["patient"]}>
            <SubmitReview></SubmitReview>
          </RoleRoute>
        ),
      },
      {
        path: "records",
        element: (
          <RoleRoute roles={["patient"]}>
            <RecordsLibrary></RecordsLibrary>
          </RoleRoute>
        ),
      },
      {
        path: "medicines",
        element: (
          <RoleRoute roles={["patient"]}>
            <MedicineHistory></MedicineHistory>
          </RoleRoute>
        ),
      },
      {
        path: "family",
        element: (
          <RoleRoute roles={["patient"]}>
            <Family></Family>
          </RoleRoute>
        ),
      },
      {
        path: "myhistory",
        element: <History></History>,
      },
      {
        path: "history-details/:id",
        element: (
          <RoleRoute roles={["patient"]}>
            <HistoryDetails></HistoryDetails>
          </RoleRoute>
        ),
      },
    ],
  },
  { path: "*", element: <NotFound /> },
]);
