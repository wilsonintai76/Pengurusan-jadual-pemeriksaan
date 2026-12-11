import type { Dispatch, SetStateAction } from 'react';
import { dataApi } from '@/lib/dataApi';
import { clearSession, fetchAuthMeta, type AuthSession } from '@/lib/authClient';
import type { AppointmentSummary, RoleAssignment, UserSession } from '@/lib/types';

/**
 * Respons kemaskini pegawai mungkin tidak membawa senarai peranan; kekalkan
 * peranan sedia ada supaya penapis/statistik capaian tidak hilang sementara.
 */
function gabungPeranan(baharu: UserSession, lama?: UserSession): UserSession {
  return baharu.roles && baharu.roles.length > 0
    ? baharu
    : { ...baharu, roles: lama?.roles ?? [] };
}

interface UseProfileActionsDeps {
  currentUser: UserSession | null;
  users: UserSession[];
  setCurrentUser: (user: UserSession | null) => void;
  setUsers: Dispatch<SetStateAction<UserSession[]>>;
  setShowLanding: (show: boolean) => void;
  setMustChangePassword: (required: boolean) => void;
  setShowUserProfileModal: (show: boolean) => void;
  setAppointment: (appointment: AppointmentSummary | null) => void;
  setMyAssignments: (assignments: RoleAssignment[]) => void;
  reloadFromD1: () => Promise<void>;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

/** Pengendali sesi, profil pengguna dan CRUD direktori pegawai. */
export function useProfileActions({
  currentUser,
  users,
  setCurrentUser,
  setUsers,
  setShowLanding,
  setMustChangePassword,
  setShowUserProfileModal,
  setAppointment,
  setMyAssignments,
  reloadFromD1,
  showToast,
}: UseProfileActionsDeps) {
  const handleSaveUserProfile = (updatedUser: UserSession) => {
    setCurrentUser(updatedUser);
    try {
      sessionStorage.setItem('ejas_auth_user', JSON.stringify(updatedUser));
    } catch (e) {
      console.error('Error saving user profile to sessionStorage', e);
    }

    dataApi.officers
      .save(updatedUser)
      .then((saved) => {
        setUsers((prev) => prev.map((u) => (u.email === updatedUser.email ? saved : u)));
      })
      .catch((error: Error) => showToast(`Gagal menyimpan profil ke D1: ${error.message}`, 'error'));
  };

  const handleAuthSuccess = (session: AuthSession) => {
    const user = session.user;
    setCurrentUser(user);
    try {
      sessionStorage.setItem('ejas_auth_user', JSON.stringify(user));
    } catch {
      // abaikan ralat storan setempat
    }
    setShowLanding(false);

    // Kata laluan sementara: paksa tukar sebelum portal digunakan (Worker turut menyekat).
    if (session.mustChangePassword) {
      setMustChangePassword(true);
      showToast('Sila tukar kata laluan sementara anda untuk meneruskan.', 'info');
      return;
    }

    showToast(`Selamat kembali, ${user.name} (${user.dept})`, 'success');

    // Muat semula data dengan token baharu — muatan awal berlaku sebelum log masuk.
    reloadFromD1().catch((error: Error) =>
      showToast(`Gagal memuatkan data daripada Cloudflare D1: ${error.message}`, 'error')
    );

    fetchAuthMeta().then((meta) => {
      setAppointment(meta?.appointment ?? null);
      setMyAssignments(meta?.assignments ?? []);
    });

    dataApi.officers
      .save(user)
      .then((saved) => {
        setCurrentUser(saved);
        try {
          sessionStorage.setItem('ejas_auth_user', JSON.stringify(saved));
        } catch {
          // abaikan ralat storan setempat
        }
        setUsers((prev) => {
          const exists = prev.some((u) => u.email === saved.email);
          return exists
            ? prev.map((u) => (u.email === saved.email ? gabungPeranan(saved, u) : u))
            : [saved, ...prev];
        });
      })
      .catch((error: Error) =>
        showToast(`Sesi dibuka, tetapi direktori pegawai gagal disegerakkan: ${error.message}`, 'error')
      );
  };

  const handleLogout = () => {
    clearSession();
    try {
      sessionStorage.removeItem('ejas_auth_user');
    } catch {
      // abaikan ralat storan setempat
    }
    setCurrentUser(null);
    setMustChangePassword(false);
    setShowUserProfileModal(false);
    setShowLanding(true);
    showToast('Anda telah berjaya log keluar dari Portal Pengurusan Aset POLIKU.', 'info');
  };

  const handleUpdateUser = (updatedUser: UserSession) => {
    dataApi.officers
      .update(updatedUser)
      .then((saved) => {
        setUsers((prev) =>
          prev.map((u) => {
            const sama = updatedUser.id ? u.id === updatedUser.id : u.email === updatedUser.email;
            return sama ? gabungPeranan(saved, u) : u;
          })
        );

        if (currentUser?.email === updatedUser.email) {
          setCurrentUser(saved);
          try {
            sessionStorage.setItem('ejas_auth_user', JSON.stringify(saved));
          } catch (e) {
            console.error(e);
          }
        }

        showToast(`Maklumat pegawai ${saved.name} berjaya dikemaskini.`, 'success');
      })
      .catch((error: Error) => showToast(`Gagal mengemaskini pegawai: ${error.message}`, 'error'));
  };

  const handleDeleteUser = (userEmail: string) => {
    const target = users.find((u) => u.email === userEmail);
    if (!target) return;
    if (currentUser?.email === userEmail) {
      showToast('Tidak boleh memadam akaun pegawai yang sedang aktif log masuk.', 'error');
      return;
    }

    dataApi.officers
      .remove(target.id || userEmail)
      .then(() => {
        setUsers((prev) => prev.filter((u) => u.email !== userEmail));
        showToast(`Pegawai ${target.name} telah dipadam dari direktori.`, 'info');
      })
      .catch((error: Error) => showToast(`Gagal memadam pegawai: ${error.message}`, 'error'));
  };

  return {
    handleSaveUserProfile,
    handleAuthSuccess,
    handleLogout,
    handleUpdateUser,
    handleDeleteUser,
  };
}
