export default function PartnerLoading() {
  return (
    <div className="min-h-[60vh] p-6 space-y-6 animate-pulse">
      <div className="space-y-2">
        <div className="h-7 w-52 bg-[#e5e5ea] rounded-lg" />
        <div className="h-4 w-72 bg-[#e5e5ea]/70 rounded-md" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-52 bg-white rounded-[18px] border border-[#d2d2d7]/60 p-6" />
        ))}
      </div>
    </div>
  );
}
