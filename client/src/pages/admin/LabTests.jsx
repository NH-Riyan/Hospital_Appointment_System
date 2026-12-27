import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HiOutlinePlus } from "react-icons/hi2";
import Swal from "../../utils/swal";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useMe from "../../component/Hooks/useMe";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
import { apiErrorMessage } from "../../utils/dhakaDate";
import { CATEGORIES, categoryLabel } from "../../utils/records";

const TEST_CATEGORIES = CATEGORIES.filter(([code]) => code !== "prescription");
const VALID_CATEGORY_CODES = new Set(TEST_CATEGORIES.map(([code]) => code));
const MIN_PRICE = 1;
const MAX_PRICE = 100000;

function labTestErrorMessage(err) {
  const code = err?.response?.data?.error?.code;
  if (code === "duplicate_test") {
    return "A test with this name already exists.";
  }
  if (code === "price_admin_only") {
    return "Only an admin can change prices.";
  }
  if (code === "test_in_use") {
    return "This test has been ordered before. Disable it instead.";
  }
  return apiErrorMessage(err, "Something went wrong. Please try again.");
}

function validateName(raw) {
  const trimmed = String(raw ?? "").trim();
  if (trimmed.length < 2 || trimmed.length > 120) {
    return { error: "Test name must be between 2 and 120 characters." };
  }
  return { value: trimmed };
}

function validatePrice(raw) {
  const text = String(raw ?? "").trim();
  if (!/^\d+$/.test(text)) {
    return { error: "Price must be a whole number between 1 and 100000." };
  }
  const value = Number(text);
  if (!Number.isSafeInteger(value) || value < MIN_PRICE || value > MAX_PRICE) {
    return { error: "Price must be a whole number between 1 and 100000." };
  }
  return { value };
}

function buildEditForm(test, isAdmin) {
  const wrap = document.createElement("div");
  wrap.className = "space-y-4 text-left";

  const nameField = document.createElement("div");
  nameField.className = "app-field";
  const nameLabel = document.createElement("label");
  nameLabel.className = "app-label";
  nameLabel.htmlFor = "swal-lab-test-name";
  nameLabel.textContent = "Name";
  const nameInput = document.createElement("input");
  nameInput.id = "swal-lab-test-name";
  nameInput.type = "text";
  nameInput.maxLength = 120;
  nameInput.value = test.name;
  nameInput.className = "app-input";
  nameField.append(nameLabel, nameInput);

  const catField = document.createElement("div");
  catField.className = "app-field";
  const catLabel = document.createElement("label");
  catLabel.className = "app-label";
  catLabel.htmlFor = "swal-lab-test-category";
  catLabel.textContent = "Category";
  const catSelect = document.createElement("select");
  catSelect.id = "swal-lab-test-category";
  catSelect.className = "app-select";
  for (const [code, label] of TEST_CATEGORIES) {
    const opt = document.createElement("option");
    opt.value = code;
    opt.textContent = label;
    if (code === test.category) opt.selected = true;
    catSelect.appendChild(opt);
  }
  catField.append(catLabel, catSelect);

  const priceField = document.createElement("div");
  priceField.className = "app-field";
  const priceLabel = document.createElement("label");
  priceLabel.className = "app-label";
  priceLabel.textContent = "Price (৳)";

  let priceInput = null;
  if (isAdmin) {
    priceLabel.htmlFor = "swal-lab-test-price";
    priceInput = document.createElement("input");
    priceInput.id = "swal-lab-test-price";
    priceInput.type = "number";
    priceInput.min = String(MIN_PRICE);
    priceInput.max = String(MAX_PRICE);
    priceInput.step = "1";
    priceInput.value = String(test.price);
    priceInput.className = "app-input";
    priceField.append(priceLabel, priceInput);
  } else {
    const priceText = document.createElement("p");
    priceText.className = "text-sm font-medium text-ink tabular-nums";
    priceText.textContent = `৳${Number(test.price).toLocaleString("en-US")}`;
    priceField.append(priceLabel, priceText);
  }

  wrap.append(nameField, catField, priceField);

  return { wrap, nameInput, catSelect, priceInput };
}

const LabTests = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const { me } = useMe();
  const isAdmin = me?.role === "admin";

  const nameId = useId();
  const categoryId = useId();
  const priceId = useId();

  const [name, setName] = useState("");
  const [category, setCategory] = useState("blood_test");
  const [price, setPrice] = useState("");
  const [formNotice, setFormNotice] = useState(null);
  const [actingCode, setActingCode] = useState(null);

  const invalidateCatalog = () => {
    queryClient.invalidateQueries({ queryKey: ["adminLabTests"] });
    queryClient.invalidateQueries({ queryKey: ["labTests"] });
  };

  const {
    data: tests = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["adminLabTests"],
    queryFn: async () => (await axiosSecure.get("/admin/lab-tests")).data,
  });

  const createMutation = useMutation({
    mutationFn: async (payload) =>
      (await axiosSecure.post("/admin/lab-tests", payload)).data,
    onSuccess: (created, variables) => {
      invalidateCatalog();
      setName("");
      setCategory("blood_test");
      setPrice("");
      setFormNotice({
        tone: "success",
        text: `Added ${created?.name || variables.name}.`,
      });
    },
    onError: (err) => {
      setFormNotice({
        tone: "danger",
        text: labTestErrorMessage(err),
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ code, patch }) =>
      (
        await axiosSecure.patch(
          `/admin/lab-tests/${encodeURIComponent(code)}`,
          patch,
        )
      ).data,
    onMutate: ({ code }) => setActingCode(code),
    onSuccess: () => {
      invalidateCatalog();
    },
    onError: (err) => {
      Swal.fire({
        icon: "error",
        title: "Could not update lab test",
        text: labTestErrorMessage(err),
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => setActingCode(null),
  });

  const deleteMutation = useMutation({
    mutationFn: async (code) => {
      await axiosSecure.delete(`/admin/lab-tests/${encodeURIComponent(code)}`);
    },
    onMutate: (code) => setActingCode(code),
    onSuccess: () => {
      invalidateCatalog();
    },
    onError: (err) => {
      Swal.fire({
        icon: "error",
        title: "Could not delete lab test",
        text: labTestErrorMessage(err),
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => setActingCode(null),
  });

  const isMutating = updateMutation.isPending || deleteMutation.isPending;

  const handleAdd = (e) => {
    e.preventDefault();
    if (createMutation.isPending) return;

    const nameCheck = validateName(name);
    if (nameCheck.error) {
      setFormNotice({ tone: "danger", text: nameCheck.error });
      return;
    }

    if (!VALID_CATEGORY_CODES.has(category)) {
      setFormNotice({ tone: "danger", text: "Choose a valid category." });
      return;
    }

    const priceCheck = validatePrice(price);
    if (priceCheck.error) {
      setFormNotice({ tone: "danger", text: priceCheck.error });
      return;
    }

    setFormNotice(null);
    createMutation.mutate({
      name: nameCheck.value,
      category,
      price: priceCheck.value,
    });
  };

  const handleEdit = async (test) => {
    if (isMutating) return;

    const { wrap, nameInput, catSelect, priceInput } = buildEditForm(
      test,
      isAdmin,
    );

    const result = await Swal.fire({
      title: "Edit lab test",
      html: wrap,
      showCancelButton: true,
      confirmButtonColor: "#147d78",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Save",
      cancelButtonText: "Cancel",
      didOpen: () => nameInput.focus(),
      preConfirm: () => {
        const nameCheck = validateName(nameInput.value);
        if (nameCheck.error) {
          Swal.showValidationMessage(nameCheck.error);
          return false;
        }

        const nextCategory = catSelect.value;
        if (!VALID_CATEGORY_CODES.has(nextCategory)) {
          Swal.showValidationMessage("Choose a valid category.");
          return false;
        }

        const values = { name: nameCheck.value, category: nextCategory };
        if (isAdmin && priceInput) {
          const priceCheck = validatePrice(priceInput.value);
          if (priceCheck.error) {
            Swal.showValidationMessage(priceCheck.error);
            return false;
          }
          values.price = priceCheck.value;
        }
        return values;
      },
    });

    if (!result.isConfirmed || !result.value) return;

    const patch = {};
    if (result.value.name !== test.name) {
      patch.name = result.value.name;
    }
    if (result.value.category !== test.category) {
      patch.category = result.value.category;
    }
    if (isAdmin && result.value.price !== test.price) {
      patch.price = result.value.price;
    }

    if (Object.keys(patch).length === 0) return;

    updateMutation.mutate({ code: test.code, patch });
  };

  const handleToggle = async (test) => {
    if (isMutating) return;

    const nextActive = !test.isActive;
    const result = await Swal.fire({
      title: nextActive ? "Enable lab test?" : "Disable lab test?",
      text: nextActive
        ? `Enable ${test.name}? It will be available for new orders again.`
        : `Disable ${test.name}? It will be hidden from new orders until you enable it again.`,
      icon: nextActive ? "question" : "warning",
      showCancelButton: true,
      confirmButtonColor: nextActive ? "#147d78" : "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: nextActive ? "Enable" : "Disable",
      cancelButtonText: "Cancel",
    });

    if (result.isConfirmed) {
      updateMutation.mutate({
        code: test.code,
        patch: { isActive: nextActive },
      });
    }
  };

  const handleDelete = async (test) => {
    if (isMutating || test.everOrdered) return;

    const result = await Swal.fire({
      title: "Delete lab test?",
      text: `Delete ${test.name}? It has never been ordered, so it can be removed.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Delete",
      cancelButtonText: "Cancel",
    });

    if (result.isConfirmed) {
      deleteMutation.mutate(test.code);
    }
  };

  // One action set for both the table and the phone list.
  const renderActions = (test) => {
    const busy = isMutating && actingCode === test.code;
    return (
      <>
        <button
          type="button"
          disabled={isMutating}
          onClick={() => handleEdit(test)}
          aria-label={`Edit ${test.name}`}
          className="app-action app-action-secondary app-action-sm whitespace-nowrap"
        >
          Edit
        </button>
        <button
          type="button"
          disabled={isMutating}
          onClick={() => handleToggle(test)}
          aria-label={`${test.isActive ? "Disable" : "Enable"} ${test.name}`}
          className="app-action app-action-secondary app-action-sm whitespace-nowrap"
        >
          {busy && updateMutation.isPending ? "Updating…" : test.isActive ? "Disable" : "Enable"}
        </button>
        {!test.everOrdered && (
          <button
            type="button"
            disabled={isMutating}
            onClick={() => handleDelete(test)}
            aria-label={`Delete ${test.name}`}
            className="app-action app-action-danger app-action-sm whitespace-nowrap"
          >
            {busy && deleteMutation.isPending ? "Deleting…" : "Delete"}
          </button>
        )}
      </>
    );
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Lab tests"
          description="Tests patients can order and doctors can prescribe. Disabled tests are hidden from new orders."
        />

        {/* Add lab test form */}
        <section className="app-surface p-5 sm:p-6 space-y-4">
          <h2 className="app-section-title">Add lab test</h2>
          <form
            onSubmit={handleAdd}
            className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_160px_auto] gap-3 items-end"
            noValidate
          >
            <div className="app-field">
              <label htmlFor={nameId} className="app-label">
                Name
              </label>
              <input
                id={nameId}
                type="text"
                placeholder="e.g. Complete Blood Count"
                maxLength={120}
                value={name}
                disabled={createMutation.isPending}
                onChange={(e) => {
                  setName(e.target.value);
                  if (formNotice?.tone === "danger") setFormNotice(null);
                }}
                className="app-input"
              />
            </div>

            <div className="app-field">
              <label htmlFor={categoryId} className="app-label">
                Category
              </label>
              <select
                id={categoryId}
                value={category}
                disabled={createMutation.isPending}
                onChange={(e) => {
                  setCategory(e.target.value);
                  if (formNotice?.tone === "danger") setFormNotice(null);
                }}
                className="app-select"
              >
                {TEST_CATEGORIES.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="app-field">
              <label htmlFor={priceId} className="app-label">
                Price (৳)
              </label>
              <input
                id={priceId}
                type="number"
                min={MIN_PRICE}
                max={MAX_PRICE}
                step={1}
                placeholder="e.g. 500"
                value={price}
                disabled={createMutation.isPending}
                onChange={(e) => {
                  setPrice(e.target.value);
                  if (formNotice?.tone === "danger") setFormNotice(null);
                }}
                className="app-input"
              />
            </div>

            <button
              type="submit"
              disabled={createMutation.isPending}
              className="app-action w-full sm:w-auto whitespace-nowrap"
            >
              <HiOutlinePlus className="w-4 h-4 shrink-0" aria-hidden="true" />
              {createMutation.isPending ? "Adding…" : "Add test"}
            </button>
          </form>

          {formNotice && (
            <p
              role={formNotice.tone === "danger" ? "alert" : "status"}
              className={`app-notice app-notice-${formNotice.tone}`}
            >
              {formNotice.text}
            </p>
          )}
        </section>

        {/* Lab tests list */}
        {isLoading ? (
          <LoadingState label="Loading lab tests" />
        ) : isError ? (
          <ErrorState
            title="Failed to load lab tests"
            description={apiErrorMessage(
              error,
              "Check your connection and try again.",
            )}
            onRetry={refetch}
          />
        ) : tests.length === 0 ? (
          <EmptyState
            title="No lab tests yet."
            description="Add a lab test using the form above."
          />
        ) : (
          <>
            <div className="hidden md:block app-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Category</th>
                    <th>Price</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {tests.map((test) => (
                    <tr key={test.code} className={test.isActive ? "" : "opacity-60"}>
                      <td>
                        <p className="font-semibold text-ink text-sm">{test.name}</p>
                      </td>
                      <td>
                        <span className="text-sm text-ink whitespace-nowrap">{categoryLabel(test.category)}</span>
                      </td>
                      <td>
                        <span className="text-sm text-ink whitespace-nowrap tabular-nums">৳{Number(test.price).toLocaleString("en-US")}</span>
                      </td>
                      <td>
                        <StatusBadge tone={test.isActive ? "success" : "neutral"}>
                          {test.isActive ? "Active" : "Disabled"}
                        </StatusBadge>
                      </td>
                      <td className="text-right">
                        <div className="inline-flex items-center justify-end gap-2 whitespace-nowrap">{renderActions(test)}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="md:hidden app-surface divide-y divide-line" role="list">
              {tests.map((test) => (
                <li key={test.code} className={`p-4 space-y-3 ${test.isActive ? "" : "opacity-60"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink text-sm break-words">{test.name}</p>
                      <p className="text-xs text-muted">
                        {categoryLabel(test.category)} · <span className="tabular-nums">৳{Number(test.price).toLocaleString("en-US")}</span>
                      </p>
                    </div>
                    <StatusBadge tone={test.isActive ? "success" : "neutral"}>
                      {test.isActive ? "Active" : "Disabled"}
                    </StatusBadge>
                  </div>
                  <div className="pt-2 border-t border-line flex flex-wrap items-center gap-2">{renderActions(test)}</div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
};

export default LabTests;
