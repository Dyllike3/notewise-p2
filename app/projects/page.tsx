export default function ProjectsDashboard() {
  return (
    <main className="workspace-width py-12 sm:py-20">
      <h1 className="font-serif text-4xl tracking-tight sm:text-6xl">
        Projects Dashboard
      </h1>
      <div className="mt-8 grid min-h-56 place-content-center justify-items-center gap-5 rounded-xl border border-stone-300 bg-white px-6 text-center sm:min-h-72">
        <span aria-hidden="true" className="folder-icon" />
        <p className="text-lg font-medium">No projects yet.</p>
      </div>
    </main>
  );
}
