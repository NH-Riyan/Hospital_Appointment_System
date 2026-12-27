import { useId, useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HiOutlinePencilSquare, HiOutlinePlus, HiOutlineTrash } from "react-icons/hi2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from "../../component/UI";
import { apiErrorMessage } from "../../utils/dhakaDate";
import Swal from "../../utils/swal";

function validateDepartmentName(raw) {
  const trimmed = String(raw || "").trim();
  if (trimmed.length < 2) {
    return "Department name must be at least 2 characters.";
  }
  if (trimmed.length > 80) {
    return "Department name must be 80 characters or fewer.";
  }
  if (!/[a-z0-9]/i.test(trimmed)) {
    return "Department name must contain letters or digits.";
  }
  return "";
}

const Departments = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();

  const [newName, setNewName] = useState("");
  const [createError, setCreateError] = useState("");
  const newNameId = useId();

  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");
  const [editError, setEditError] = useState("");

  const {
    data: departments = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["departments"],
    queryFn: async () => (await axiosSecure.get("/departments")).data,
  });

  const createMutation = useMutation({
    mutationFn: async (name) =>
      (await axiosSecure.post("/admin/departments", { name })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["departments"] });
      setNewName("");
      setCreateError("");
    },
    onError: (err) => {
      setCreateError(apiErrorMessage(err, "Could not create department."));
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, name }) =>
      (await axiosSecure.patch(`/admin/departments/${id}`, { name })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["departments"] });
      setEditingId(null);
      setEditName("");
      setEditError("");
    },
    onError: (err) => {
      setEditError(apiErrorMessage(err, "Could not update department."));
    },
  });

  const [removingId, setRemovingId] = useState(null);
  const removeMutation = useMutation({
    mutationFn: async (dept) => axiosSecure.delete(`/admin/departments/${dept.id}`),
    onMutate: (dept) => setRemovingId(dept.id),
    onSuccess: (_res, dept) => {
      Swal.fire({
        icon: "success",
        title: "Department removed",
        text: `${dept.name} no longer appears in doctor profiles or search.`,
        confirmButtonColor: "#147d78",
      });
    },
    onError: (err, dept) => {
      const inUse = err?.response?.data?.error?.code === "department_in_use";
      Swal.fire({
        icon: inUse ? "info" : "error",
        title: inUse ? `${dept.name} still has doctors` : "Could not remove department",
        text: apiErrorMessage(err, "Please try again."),
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => {
      setRemovingId(null);
      queryClient.invalidateQueries({ queryKey: ["departments"] });
    },
  });

  const confirmRemove = async (dept) => {
    if (removeMutation.isPending) return;
    const result = await Swal.fire({
      icon: "warning",
      title: `Remove ${dept.name}?`,
      text: "It will disappear from doctor profiles and search. A department that still has doctors cannot be removed.",
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Remove department",
      cancelButtonText: "Keep it",
    });
    if (result.isConfirmed) removeMutation.mutate(dept);
  };

  const removeButton = (dept, extra = "") => (
    <button
      type="button"
      onClick={() => confirmRemove(dept)}
      disabled={removeMutation.isPending}
      aria-label={`Remove ${dept.name}`}
      className={`app-action app-action-danger app-action-sm ${extra}`}
    >
      <HiOutlineTrash className="w-4 h-4 shrink-0" aria-hidden="true" />
      {removingId === dept.id ? "Removing…" : "Remove"}
    </button>
  );

  const handleCreate = (e) => {
    e.preventDefault();
    if (createMutation.isPending) return;
    const problem = validateDepartmentName(newName);
    if (problem) {
      setCreateError(problem);
      return;
    }
    setCreateError("");
    createMutation.mutate(newName.trim());
  };

  const startEdit = (dept) => {
    setEditingId(dept.id);
    setEditName(dept.name);
    setEditError("");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditName("");
    setEditError("");
  };

  const handleUpdate = (e, id) => {
    e.preventDefault();
    if (updateMutation.isPending) return;
    const problem = validateDepartmentName(editName);
    if (problem) {
      setEditError(problem);
      return;
    }
    setEditError("");
    updateMutation.mutate({ id, name: editName.trim() });
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Departments"
          description="Create, rename and remove hospital departments used across doctor profiles and search."
          action={
            <Link to="/docList" className="app-action app-action-secondary">
              Doctor directory
            </Link>
          }
        />

        {/* Create Form */}
        <section className="app-surface p-5 sm:p-6 space-y-4">
          <h2 className="app-section-title">Add new department</h2>
          <form
            onSubmit={handleCreate}
            className="flex flex-wrap items-end gap-3"
            noValidate
          >
            <div className="app-field flex-1 min-w-[200px]">
              <label htmlFor={newNameId} className="app-label">
                Department name
              </label>
              <input
                id={newNameId}
                type="text"
                placeholder="e.g. Cardiology (2–80 characters)"
                maxLength={80}
                value={newName}
                disabled={createMutation.isPending}
                aria-invalid={Boolean(createError)}
                onChange={(e) => {
                  setNewName(e.target.value);
                  setCreateError("");
                }}
                className="app-input"
              />
            </div>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="app-action"
            >
              <HiOutlinePlus className="w-4 h-4 shrink-0" aria-hidden="true" />
              {createMutation.isPending ? "Adding…" : "Add department"}
            </button>
          </form>
          {createError && (
            <p role="alert" className="app-error-text">
              {createError}
            </p>
          )}
        </section>

        {/* Department List */}
        {isLoading ? (
          <LoadingState label="Loading departments" />
        ) : isError ? (
          <ErrorState
            title="Failed to load departments"
            description={apiErrorMessage(
              error,
              "Check your connection and try again.",
            )}
            onRetry={refetch}
          />
        ) : departments.length === 0 ? (
          <EmptyState
            title="No departments yet"
            description="Create the first department using the form above."
          />
        ) : (
          <>
            <div className="hidden md:block app-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Slug</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {departments.map((dept) => {
                    const isEditing = editingId === dept.id;
                    const editInputId = `dept-edit-input-${dept.id}`;
                    return (
                      <tr key={dept.id}>
                        <td>
                          {isEditing ? (
                            <form
                              id={`dept-edit-${dept.id}`}
                              onSubmit={(e) => handleUpdate(e, dept.id)}
                              className="app-field"
                              noValidate
                            >
                              <label htmlFor={editInputId} className="sr-only">
                                Edit department name
                              </label>
                              <input
                                id={editInputId}
                                type="text"
                                maxLength={80}
                                value={editName}
                                disabled={updateMutation.isPending}
                                aria-invalid={Boolean(editError)}
                                onChange={(e) => {
                                  setEditName(e.target.value);
                                  setEditError("");
                                }}
                                className="app-input max-w-sm"
                                autoFocus
                              />
                              {editError && (
                                <p role="alert" className="app-error-text">
                                  {editError}
                                </p>
                              )}
                            </form>
                          ) : (
                            <span className="font-semibold text-ink text-sm">
                              {dept.name}
                            </span>
                          )}
                        </td>
                        <td>
                          <span className="font-mono text-xs text-muted">
                            {dept.slug}
                          </span>
                        </td>
                        <td className="text-right">
                          {isEditing ? (
                            <div className="inline-flex gap-2">
                              <button
                                type="submit"
                                form={`dept-edit-${dept.id}`}
                                disabled={updateMutation.isPending}
                                className="app-action app-action-sm"
                              >
                                {updateMutation.isPending ? "Saving…" : "Save"}
                              </button>
                              <button
                                type="button"
                                disabled={updateMutation.isPending}
                                onClick={cancelEdit}
                                className="app-action app-action-secondary app-action-sm"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => startEdit(dept)}
                                className="app-action app-action-secondary app-action-sm"
                              >
                                <HiOutlinePencilSquare
                                  className="w-4 h-4 shrink-0"
                                  aria-hidden="true"
                                />
                                Rename
                              </button>
                              {removeButton(dept)}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="md:hidden app-surface divide-y divide-line" role="list">
              {departments.map((dept) => {
                const isEditing = editingId === dept.id;
                const editInputId = `dept-mobile-edit-${dept.id}`;

                return (
                  <li key={dept.id} className="p-4 space-y-3">
                    {isEditing ? (
                      <form
                        onSubmit={(e) => handleUpdate(e, dept.id)}
                        className="space-y-3"
                        noValidate
                      >
                        <div className="app-field">
                          <label htmlFor={editInputId} className="app-label">
                            Department name
                          </label>
                          <input
                            id={editInputId}
                            type="text"
                            maxLength={80}
                            value={editName}
                            disabled={updateMutation.isPending}
                            aria-invalid={Boolean(editError)}
                            onChange={(e) => {
                              setEditName(e.target.value);
                              setEditError("");
                            }}
                            className="app-input"
                            autoFocus
                          />
                          {editError && (
                            <p role="alert" className="app-error-text">
                              {editError}
                            </p>
                          )}
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="submit"
                            disabled={updateMutation.isPending}
                            className="app-action app-action-sm"
                          >
                            {updateMutation.isPending ? "Saving…" : "Save"}
                          </button>
                          <button
                            type="button"
                            disabled={updateMutation.isPending}
                            onClick={cancelEdit}
                            className="app-action app-action-secondary app-action-sm"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 flex-1 basis-36">
                          <p className="font-semibold text-ink text-sm break-words">
                            {dept.name}
                          </p>
                          <p className="font-mono text-xs text-muted truncate">
                            {dept.slug}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEdit(dept)}
                            className="app-action app-action-secondary app-action-sm"
                          >
                            <HiOutlinePencilSquare
                              className="w-4 h-4 shrink-0"
                              aria-hidden="true"
                            />
                            Rename
                          </button>
                          {removeButton(dept)}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </div>
  );
};

export default Departments;
