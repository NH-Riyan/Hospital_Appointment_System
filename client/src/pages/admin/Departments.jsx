import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FaEdit, FaPlus } from "react-icons/fa";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "../../component/UI";
import { apiErrorMessage } from "../../utils/dhakaDate";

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
          description="Create and rename hospital departments used across doctor profiles and search."
        />

        {/* Create Form */}
        <section className="app-surface p-5 sm:p-6 space-y-4">
          <h2 className="app-section-title">Add new department</h2>
          <form onSubmit={handleCreate} className="flex flex-wrap items-end gap-3" noValidate>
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
              <FaPlus className="w-3.5 h-3.5" aria-hidden="true" />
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
          <div className="app-table-wrap">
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
                          <button
                            type="button"
                            onClick={() => startEdit(dept)}
                            className="app-action app-action-secondary app-action-sm"
                          >
                            <FaEdit className="w-3.5 h-3.5" aria-hidden="true" />{" "}
                            Rename
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default Departments;
