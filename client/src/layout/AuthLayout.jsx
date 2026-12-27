import { Outlet, ScrollRestoration } from 'react-router'
import { scrollKey } from "../utils/scrollKey";

const AuthLayout = () => {
  return (
    <div className='min-h-screen bg-slate-50'>
         <Outlet ></Outlet>
         <ScrollRestoration getKey={scrollKey} />
    </div>
  )
}

export default AuthLayout
