import ScoreLoopScan from "@/components/scoreloopscan";

export default function Home() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-black text-white">
      <div className="w-full max-w-xl p-8">
        <h1 className="text-3xl font-semibold mb-6 text-center">
          SEO Rater
        </h1>

        <ScoreLoopScan
          label="Run SEO Scan"
          caption="Analyze a website and generate a technical SEO score."
        />
      </div>
    </main>
  );
}
