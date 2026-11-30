import OkinawaStudyTourPage from '../../st-mode/page';

export const dynamic = 'force-dynamic';

// The production LIFF app may use /liff/production as its Endpoint URL.
// LIFF appends the /st-mode suffix to that base path, so keep this alias
// pointed at the same Okinawa ST page as /liff/st-mode.
export default function ProductionOkinawaStudyTourPage() {
  return <OkinawaStudyTourPage />;
}
