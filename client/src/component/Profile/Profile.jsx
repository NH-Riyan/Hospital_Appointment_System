import UserProfile from "./userProfile";
import DocProfile from "./DocProfile";
import useMe from "../Hooks/useMe";

const Profile = () => {
  const { me, isLoading: loading } = useMe();
  const role = me?.role;


  if (loading) {
    return <span className="loading loading-infinity loading-xl"></span>;
  }

  if (!role) {
    return <div className="text-center mt-10">No role found</div>;
  }

  if (role === "doctor") {
    return <DocProfile />;
  }
  return <UserProfile />;
};

export default Profile;
