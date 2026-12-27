import { useEffect, useState } from 'react'
import { AuthContext } from './AuthContext'
import { auth } from '../Firebase/firebase.init';
import { EmailAuthProvider, createUserWithEmailAndPassword, onAuthStateChanged, reauthenticateWithCredential, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updateProfile } from 'firebase/auth';

const AuthProvider = ({children}) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    const createUser = (email, password) => {
        setLoading(true);
        return createUserWithEmailAndPassword(auth, email, password)
            .finally(() => setLoading(false));
    }

    const signIn = (email, password) => {
        setLoading(true);
        return signInWithEmailAndPassword(auth, email, password)
            .finally(() => setLoading(false));
    }

    const updateUserProfile = profileInfo => {
        return updateProfile(auth.currentUser, profileInfo);
    }

    const logOut = () => {
        setLoading(true);
        return signOut(auth)
            .finally(() => setLoading(false));
    }

    const sendVerificationEmail = () => {
        if (!auth.currentUser) {
            return Promise.reject(new Error("No authenticated user."));
        }
        return sendEmailVerification(auth.currentUser);
    }

    const resetPassword = (email) => {
        return sendPasswordResetEmail(auth, email);
    }

    const confirmPassword = async (password) => {
        if (!auth.currentUser) {
            throw new Error("No authenticated user.");
        }
        const credential = EmailAuthProvider.credential(auth.currentUser.email, password);
        await reauthenticateWithCredential(auth.currentUser, credential);
        await auth.currentUser.getIdToken(true);
    }

    const reloadUser = async () => {
        if (!auth.currentUser) return false;
        await auth.currentUser.reload();
        await auth.currentUser.getIdToken(true);
        const current = auth.currentUser;
        setUser({
            ...current,
            uid: current.uid,
            email: current.email,
            emailVerified: current.emailVerified,
            displayName: current.displayName,
            photoURL: current.photoURL,
        });
        return current.emailVerified;
    }

    useEffect(() => {
        const unSubscribe = onAuthStateChanged(auth, currentUser => {
            setUser(currentUser);
            setLoading(false);
        });

        return () => {
            unSubscribe();
        }
    }, [])


    const authInfo = {
        user,
        loading,
        createUser,
        signIn,
        updateUserProfile,
        logOut,
        sendVerificationEmail,
        resetPassword,
        confirmPassword,
        reloadUser
    }

  return (
       <AuthContext.Provider value={authInfo}>
       {children}
    </AuthContext.Provider>
  )
}

export default AuthProvider