export default function PortalLoading() {
  return (
    <div className="min-h-[60vh] p-6 space-y-6 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-7 w-56 bg-[#e5e5ea] rounded-lg" />
          <div className="h-4 w-80 bg-[#e5e5ea]/70 rounded-md" />
        </div>
        <div className="h-10 w-36 bg-[#e5e5ea] rounded-full" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 bg-white rounded-[18px] border border-[#d2d2d7]/60 p-5" />
        ))}
      </div>
      <div className="h-80 bg-white rounded-[18px] border border-[#d2d2d7]/60 p-6" />
    </div>
  );
}
