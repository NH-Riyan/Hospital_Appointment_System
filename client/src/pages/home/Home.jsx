import { useContext } from "react";
import { Navigate } from "react-router";
import { AuthContext } from "../../Context/AuthContext";
import { useAccountGate } from "../../component/PrivateRoutes/AccountGuard";
import useMe from "../../component/Hooks/useMe";
import DocHome from "./DocHome";
import UserHome from "./UserHome";
import AdminHome from "./AdminHome";
import AssistantHome from "./AssistantHome";
import { LoadingState } from "../../component/UI";

const Home = () => {
  const { user } = useContext(AuthContext);
  const gate = useAccountGate();
  const { me, isLoading: loading } = useMe();
  const role = me?.role;

  if (user && gate) return gate;
  if (loading) return <LoadingState label="Loading your workspace" />;
  if (role === "admin") return <AdminHome />;
  if (role === "doctor") return <DocHome />;
  if (role === "assistant") return <AssistantHome />;
  if (role === "staff") return <Navigate to="/reports" replace />;
  return <UserHome />;
};

export default Home;
