import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  getDocs,
  collection,
  addDoc,
  updateDoc,
  deleteDoc
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { app } from "./firebase.js";
import { showLoading, hideLoading } from "./loading.js";
import { showPopup } from "./popup.js";

const auth = getAuth(app);
const db   = getFirestore(app);

// DOM
const storyList          = document.getElementById("storyList");
const openCreateModalBtn = document.getElementById("openCreateModal");
const createModal        = document.getElementById("createModal");
const closeModalBtn      = document.getElementById("closeModalBtn");
const projectNameDisplay = document.getElementById("projectName");
const saveStoryBtn       = document.getElementById("saveStoryBtn");
const priorityInput      = document.getElementById("priorityInput");
const estimateInput      = document.getElementById("estimateInput");
const assignmentInput    = document.getElementById("assignmentInput");
const descriptionInput   = document.getElementById("descriptionInput");
const spikeInput         = document.getElementById("spikeInput");
const statusInput        = document.getElementById("statusInput");
const deleteModal        = document.getElementById("deleteModal");
const confirmDeleteBtn   = document.getElementById("confirmDeleteBtn");
const cancelDeleteBtn    = document.getElementById("cancelDeleteBtn");
const totalStoriesDisplay = document.getElementById("totalStories");
const totalStoryPointsDisplay = document.getElementById("totalStoryPoints");
const exportJsonBtn      = document.getElementById("exportJsonBtn");
const importJsonBtn      = document.getElementById("importJsonBtn");
const importJsonInput    = document.getElementById("importJsonInput");
const exportMdBtn        = document.getElementById("exportMdBtn");
const exportPdfBtn       = document.getElementById("exportPdfBtn");

// State
let projectId     = null;
let storyToEdit   = null;
let storyToDelete = null;
let cachedStories = [];
let currentSort   = "id";
let currentDir    = "asc";

onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.href = "/login"; return; }

  projectId = new URLSearchParams(window.location.search).get("project");
  if (!projectId) { showPopup("Error", "No project specified."); return; }

  // Get and display the current project name
  const projectSnap = await getDoc(doc(db, "projects", projectId));

  if (!projectSnap.exists()) {
    showPopup("Error", "Project not found.");
    return;
  }

  const project = projectSnap.data();

  projectNameDisplay.textContent = project.projectName || "Team Workspace";

  await loadStories();
});

// Populate assignment dropdown from project owner + sharedWithNames
async function loadAssignmentOptions() {
  const projectSnap = await getDoc(doc(db, "projects", projectId));
  if (!projectSnap.exists()) return;

  const project = projectSnap.data();
  assignmentInput.innerHTML = "";

  const ownerName = project.owner || "Owner";
  assignmentInput.innerHTML += `<option value="${ownerName}">${ownerName}</option>`;

  const sharedWithNames = project.sharedWithNames || {};
  Object.values(sharedWithNames).forEach(name => {
    assignmentInput.innerHTML += `<option value="${name}">${name}</option>`;
  });

  assignmentInput.innerHTML += `<option value="Unassigned">Unassigned</option>`;
}

async function loadStories() {
  showLoading();

  const snap = await getDocs(collection(db, "projects", projectId, "product-backlog"));
  cachedStories = snap.docs
    .filter(d => d.id !== "_placeholder")
    .map(d => ({ id: d.id, ...d.data() }));

  renderStories();
  hideLoading();
}

function sortedStories() {
  const dir = currentDir === "asc" ? 1 : -1;
  return [...cachedStories].sort((a, b) => {
    let result = 0;
    if (currentSort === "priority") result = (a.priority || 0) - (b.priority || 0);
    else if (currentSort === "estimate") result = (a.estimate || 0) - (b.estimate || 0);
    else if (currentSort === "status")   result = (a.status || "").localeCompare(b.status || "");
    else if (currentSort === "assigned") result = (a.assigned || "").localeCompare(b.assigned || "");
    else if (currentSort === "spike")    result = (a.spike || "").localeCompare(b.spike || "");
    else result = (a.numericId || 0) - (b.numericId || 0);
    return result * dir;
  });
}

function renderStories() {
  storyList.innerHTML = "";
  sortedStories().forEach(story => addStoryRow(story.id, story));
  updateHeaderIndicators();
  updateBacklogTotals();
}

// Update Product Backlog totals
function updateBacklogTotals() {
  const totalStories = cachedStories.length;

  const totalStoryPoints = cachedStories.reduce(
    (total, story) => total + (Number(story.estimate) || 0),
    0
  );

  totalStoriesDisplay.textContent = totalStories;
  totalStoryPointsDisplay.textContent = totalStoryPoints;
}

function updateHeaderIndicators() {
  document.querySelectorAll(".story-table th[data-sort]").forEach(th => {
    const arrow = th.querySelector(".sort-arrow");
    if (!arrow) return;
    if (th.dataset.sort === currentSort) {
      arrow.textContent = currentDir === "asc" ? " ↑" : " ↓";
      th.classList.add("th-active");
    } else {
      arrow.textContent = "";
      th.classList.remove("th-active");
    }
  });
}

function addStoryRow(id, story) {
  const tr = document.createElement("tr");
  tr.innerHTML = `
    <td>${story.numericId || ""}</td>
    <td>${story.description || ""}</td>
    <td>${story.priority || ""}</td>
    <td>${story.estimate ?? ""}</td>
    <td>${story.spike || ""}</td>
    <td>${story.status || ""}</td>
    <td>${story.assigned || "Unassigned"}</td>
    <td class="story-actions-cell">
      <div class="story-menu-wrapper">
        <div class="story-menu-icon" data-id="${id}">⋮</div>
        <div class="story-menu hidden" id="menu-${id}">
          <div class="story-menu-item" data-action="edit" data-id="${id}">Edit</div>
          <div class="story-menu-item" data-action="move" data-id="${id}">Move to Sprint Backlog</div>
          <div class="story-menu-item" data-action="delete" data-id="${id}">Delete</div>
        </div>
      </div>
    </td>
  `;
  storyList.appendChild(tr);
}

// Header click sorting
document.addEventListener("click", (e) => {
  const th = e.target.closest("th[data-sort]");
  if (!th) return;
  const sort = th.dataset.sort;
  if (sort === currentSort) {
    currentDir = currentDir === "asc" ? "desc" : "asc";
  } else {
    currentSort = sort;
    currentDir = "asc";
  }
  renderStories();
});

// Open/close 3-dots menus
document.addEventListener("click", (e) => {
  if (e.target.classList.contains("story-menu-icon")) {
    const id = e.target.dataset.id;
    document.querySelectorAll(".story-menu").forEach(m => {
      m.classList.toggle("hidden", m.id !== `menu-${id}`);
    });
    return;
  }
  document.querySelectorAll(".story-menu").forEach(m => {
    if (!m.contains(e.target)) m.classList.add("hidden");
  });
});

// Handle menu item clicks
document.addEventListener("click", async (e) => {
  if (!e.target.classList.contains("story-menu-item")) return;
  e.stopPropagation();
  document.querySelectorAll(".story-menu").forEach(m => m.classList.add("hidden"));

  const { action, id } = e.target.dataset;
  if (action === "edit")   openEditModal(id);
  if (action === "move")   await moveToSprintBacklog(id);
  if (action === "delete") openDeleteModal(id);
});

async function moveToSprintBacklog(storyId) {
  const ref = doc(db, "projects", projectId, "product-backlog", storyId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;

  const story = snap.data();

// When a story is moved to the sprint backlog, change it's "Ready" status to "Not Done"
  if (story.status === "Ready") {
   story.status = "Not Done";
}


//Prevent "Not Ready" stories from moving to the sprint backlog
  if (story.status === "Not Ready") {
    showPopup(
      "Cannot move story",
      "This story is marked 'Not Ready' and can't be added to the current sprint backlog. Please mark as 'Ready' to proceed."
    );
    return;
  }

  // Prevent unassigned stories from moving to the sprint backlog
  if (!story.assigned || story.assigned.trim() === "" || story.assigned === "Unassigned") {
    showPopup(
      "Cannot Move Story",
      "Please assign this story to a team member before moving it to the sprint backlog."
    );
    return;
  }

  await addDoc(collection(db, "projects", projectId, "sprint-backlog"), story);
  await deleteDoc(ref);
  await loadStories();
}

// Delete modal
function openDeleteModal(storyId) {
  storyToDelete = storyId;
  deleteModal.classList.remove("hidden");
}

confirmDeleteBtn.onclick = async () => {
  if (!storyToDelete) return;
  await deleteDoc(doc(db, "projects", projectId, "product-backlog", storyToDelete));
  storyToDelete = null;
  deleteModal.classList.add("hidden");
  await loadStories();
};

cancelDeleteBtn.onclick = () => {
  storyToDelete = null;
  deleteModal.classList.add("hidden");
};

// Create modal
openCreateModalBtn.onclick = async () => {
  storyToEdit = null;
  priorityInput.value = "";
  estimateInput.value = "";
  descriptionInput.value = "";
  spikeInput.value = "No";
  statusInput.value = "Not Ready";
  await loadAssignmentOptions();
  assignmentInput.value = "Unassigned";
  createModal.classList.remove("hidden");
};

closeModalBtn.onclick = () => createModal.classList.add("hidden");

saveStoryBtn.onclick = async () => {
  const priority    = Number(priorityInput.value || 0);
  const estimate    = Number(estimateInput.value || 0);
  const assigned    = assignmentInput.value.trim() || "Unassigned";
  const description = descriptionInput.value.trim();
  const spike       = spikeInput.value;
  const status      = statusInput.value;

  if (!description) {
    showPopup("Missing Description", "Please enter a description for the user story.");
    return;
  }

  if (priority < 1 || priority > 10) {
    showPopup("Invalid Priority", "Priority must be between 1 and 10.");
    return;
  }

  if (estimate < 0) {
    showPopup("Invalid Estimate", "Estimate cannot be negative.");
    return;
  }

  // Edit mode
  if (storyToEdit) {
    await updateDoc(doc(db, "projects", projectId, "product-backlog", storyToEdit), {
      priority, estimate, assigned, description, spike, status
    });
    storyToEdit = null;
    createModal.classList.add("hidden");
    await loadStories();
    return;
  }

  // Create mode — increment latestStoryId
  const projectRef  = doc(db, "projects", projectId);
  const projectSnap = await getDoc(projectRef);
  const nextId = (projectSnap.exists() ? projectSnap.data().latestStoryId || 0 : 0) + 1;

  await updateDoc(projectRef, { latestStoryId: nextId });
  await addDoc(collection(db, "projects", projectId, "product-backlog"), {
    numericId: nextId, priority, estimate, assigned, description, spike, status
  });

  createModal.classList.add("hidden");
  await loadStories();
};

// Edit modal — pre-fill form with existing story data
async function openEditModal(storyId) {
  const snap = await getDoc(doc(db, "projects", projectId, "product-backlog", storyId));
  if (!snap.exists()) return;

  const s = snap.data();
  storyToEdit = storyId;

  await loadAssignmentOptions();
  priorityInput.value    = s.priority ?? "";
  estimateInput.value    = s.estimate ?? "";
  descriptionInput.value = s.description ?? "";
  spikeInput.value       = s.spike ?? "No";
  statusInput.value      = s.status ?? "Not Ready";
  assignmentInput.value  = s.assigned ?? "Unassigned";

  createModal.classList.remove("hidden");
}

// ── Export JSON ──────────────────────────────────────────────────
// Downloads every story currently in the product backlog as a .json file.
// Firestore's internal doc id is left out since Import always creates fresh docs.

exportJsonBtn.onclick = () => {
  if (!cachedStories.length) {
    showPopup("Nothing to Export", "The product backlog is empty.");
    return;
  }

  const exportPayload = {
    exportedAt: new Date().toISOString(),
    projectId,
    stories: cachedStories.map(s => ({
      numericId:   s.numericId ?? null,
      priority:    s.priority ?? 0,
      estimate:    s.estimate ?? 0,
      spike:       s.spike ?? "No",
      status:      s.status ?? "Not Ready",
      assigned:    s.assigned ?? "Unassigned",
      description: s.description ?? ""
    }))
  };

  const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: "application/json" });
  const url  = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = `product-backlog-${projectId}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

// ── Import JSON ──────────────────────────────────────────────────
// Adds every story in the chosen JSON file to the CURRENT product backlog
// as new stories (existing stories are left untouched). Accepts either a
// raw array of story objects, or an object with a "stories" array —
// i.e. exactly what Export JSON produces.

importJsonBtn.onclick = () => importJsonInput.click();

importJsonInput.onchange = async () => {
  const file = importJsonInput.files[0];
  importJsonInput.value = ""; // allow re-selecting the same file later
  if (!file) return;

  let parsed;
  try {
    parsed = JSON.parse(await file.text());
  } catch (err) {
    showPopup("Invalid File", "That file isn't valid JSON.");
    return;
  }

  const items = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.stories)
      ? parsed.stories
      : null;

  if (!items) {
    showPopup("Invalid Format", 'Expected a JSON array of stories, or an object with a "stories" array.');
    return;
  }

  // Validate + normalize each entry. A description is the only hard requirement
  // (mirrors the validation in saveStoryBtn); everything else falls back to a default.
  const valid = [];
  let skipped = 0;

  items.forEach(item => {
    const description = typeof item?.description === "string" ? item.description.trim() : "";
    if (!description) { skipped++; return; }

    const priority = Number(item.priority ?? 0);
    const estimate = Number(item.estimate ?? 0);

    valid.push({
      description,
      priority: priority >= 1 && priority <= 10 ? priority : 0,
      estimate: estimate >= 0 ? estimate : 0,
      assigned: typeof item.assigned === "string" && item.assigned.trim() ? item.assigned.trim() : "Unassigned",
      spike:    item.spike === "Yes" ? "Yes" : "No",
      status:   item.status === "Ready" ? "Ready" : "Not Ready"
    });
  });

  if (!valid.length) {
    showPopup("Nothing to Import", "No valid stories were found in that file. Each story needs at least a description.");
    return;
  }

  showLoading();

  // Assign fresh numericIds continuing from the project's latestStoryId counter,
  // same as manual story creation does.
  const projectRef  = doc(db, "projects", projectId);
  const projectSnap = await getDoc(projectRef);
  let nextId = projectSnap.exists() ? (projectSnap.data().latestStoryId || 0) : 0;

  for (const story of valid) {
    nextId += 1;
    await addDoc(collection(db, "projects", projectId, "product-backlog"), {
      numericId: nextId,
      ...story
    });
  }

  await updateDoc(projectRef, { latestStoryId: nextId });

  hideLoading();
  await loadStories();

  showPopup(
    "Import Complete",
    `Imported ${valid.length} stor${valid.length === 1 ? "y" : "ies"}.` +
    (skipped > 0 ? ` Skipped ${skipped} invalid entr${skipped === 1 ? "y" : "ies"} (missing description).` : "")
  );
};

// ── Export Markdown ──────────────────────────────────────────────
// Downloads every story currently in the product backlog as a .md file.

exportMdBtn.onclick = async () => {
  if (!cachedStories.length) {
    showPopup("Nothing to Export", "The product backlog is empty.");
    return;
  }

  // Get project name
  const projectSnap = await getDoc(doc(db, "projects", projectId));
  const projectName = projectSnap.exists()
    ? projectSnap.data().projectName || "Project"
    : "Project";

  // Create Markdown heading and project information
  let markdown = `# Product Backlog\n\n`;
  markdown += `**Project:** ${projectName}\n\n`;
  markdown += `**Date:** ${new Date().toLocaleDateString()}\n\n`;

  // Create story table
  markdown += `## User Stories\n\n`;
  markdown += `| ID | User Story / Task | Priority | Story Points | Spike | Status | Assigned |\n`;
  markdown += `|---|---|---|---|---|---|---|\n`;

  sortedStories().forEach(story => {
    const description = (story.description || "")
      .replace(/\|/g, "\\|")
      .replace(/\n/g, " ");

    markdown += `| ${story.numericId || ""} `;
    markdown += `| ${description} `;
    markdown += `| ${story.priority || ""} `;
    markdown += `| ${story.estimate ?? ""} `;
    markdown += `| ${story.spike || ""} `;
    markdown += `| ${story.status || ""} `;
    markdown += `| ${story.assigned || "Unassigned"} |\n`;
  });

  // Add backlog totals
  const totalStories = cachedStories.length;

  const totalStoryPoints = cachedStories.reduce(
    (total, story) => total + (Number(story.estimate) || 0),
    0
  );

  markdown += `\n## Backlog Totals\n\n`;
  markdown += `- **Total Stories:** ${totalStories}\n`;
  markdown += `- **Total Story Points:** ${totalStoryPoints}\n`;

  // Create and download Markdown file
  const blob = new Blob([markdown], {
    type: "text/markdown;charset=utf-8"
  });

  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = `product-backlog-${projectName.replace(/[^a-z0-9]/gi, "-")}.md`;

  document.body.appendChild(a);
  a.click();
  a.remove();

  URL.revokeObjectURL(url);
};

// ── Export PDF ──────────────────────────────────────────────────
// Downloads every story currently in the product backlog as a .pdf file.

exportPdfBtn.onclick = async () => {
  if (!cachedStories.length) {
    showPopup("Nothing to Export", "The product backlog is empty.");
    return;
  }

  // Get the jsPDF library
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF();

  // Get project name
  const projectSnap = await getDoc(doc(db, "projects", projectId));
  const projectName = projectSnap.exists()
    ? projectSnap.data().projectName || "Project"
    : "Project";

  // PDF heading
  pdf.setFontSize(20);
  pdf.text("Product Backlog", 14, 20);

  pdf.setFontSize(12);
  pdf.text(`Project: ${projectName}`, 14, 30);
  pdf.text(`Date: ${new Date().toLocaleDateString()}`, 14, 37);

  // Table data
  const rows = sortedStories().map(story => [
    story.numericId || "",
    story.description || "",
    story.priority || "",
    story.estimate ?? "",
    story.spike || "",
    story.status || "",
    story.assigned || "Unassigned"
  ]);

  // Create PDF table
  pdf.autoTable({
    startY: 45,
    head: [[
      "ID",
      "User Story / Task",
      "Priority",
      "Story\nPoints",
      "Spike",
      "Status",
      "Assigned"
    ]],
    body: rows,
    theme: "grid",
    styles: {
      fontSize: 8,
      cellPadding: 3,
      overflow: "linebreak"
    },
    headStyles: {
      fillColor: [106, 90, 205]
    },
    columnStyles: {
      0: { cellWidth: 12 },
      1: { cellWidth: 65 },
      2: { cellWidth: 17 },
      3: { cellWidth: 17 },
      4: { cellWidth: 15 },
      5: { cellWidth: 20 },
      6: { cellWidth: 35 }
    },
    margin: { left: 14, right: 14 }
  });

  // Download PDF
  pdf.save(`product-backlog-${projectName.replace(/[^a-z0-9]/gi, "-")}.pdf`);
};