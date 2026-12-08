/* Small SVG country flags (country-flag-icons, MIT). Only the countries PIT shows are bundled. */
import AT from "country-flag-icons/string/3x2/AT";
import BE from "country-flag-icons/string/3x2/BE";
import BG from "country-flag-icons/string/3x2/BG";
import CH from "country-flag-icons/string/3x2/CH";
import CY from "country-flag-icons/string/3x2/CY";
import CZ from "country-flag-icons/string/3x2/CZ";
import DE from "country-flag-icons/string/3x2/DE";
import DK from "country-flag-icons/string/3x2/DK";
import EE from "country-flag-icons/string/3x2/EE";
import ES from "country-flag-icons/string/3x2/ES";
import FI from "country-flag-icons/string/3x2/FI";
import FR from "country-flag-icons/string/3x2/FR";
import GB from "country-flag-icons/string/3x2/GB";
import GR from "country-flag-icons/string/3x2/GR";
import HR from "country-flag-icons/string/3x2/HR";
import HU from "country-flag-icons/string/3x2/HU";
import IE from "country-flag-icons/string/3x2/IE";
import IS from "country-flag-icons/string/3x2/IS";
import IT from "country-flag-icons/string/3x2/IT";
import LI from "country-flag-icons/string/3x2/LI";
import LT from "country-flag-icons/string/3x2/LT";
import LU from "country-flag-icons/string/3x2/LU";
import LV from "country-flag-icons/string/3x2/LV";
import MC from "country-flag-icons/string/3x2/MC";
import MT from "country-flag-icons/string/3x2/MT";
import NL from "country-flag-icons/string/3x2/NL";
import NO from "country-flag-icons/string/3x2/NO";
import PL from "country-flag-icons/string/3x2/PL";
import PT from "country-flag-icons/string/3x2/PT";
import RO from "country-flag-icons/string/3x2/RO";
import SE from "country-flag-icons/string/3x2/SE";
import SI from "country-flag-icons/string/3x2/SI";
import SK from "country-flag-icons/string/3x2/SK";
import SM from "country-flag-icons/string/3x2/SM";
import TR from "country-flag-icons/string/3x2/TR";
import US from "country-flag-icons/string/3x2/US";
import CA from "country-flag-icons/string/3x2/CA";
import BR from "country-flag-icons/string/3x2/BR";
import MX from "country-flag-icons/string/3x2/MX";
import AR from "country-flag-icons/string/3x2/AR";
import CL from "country-flag-icons/string/3x2/CL";
import CO from "country-flag-icons/string/3x2/CO";
import PE from "country-flag-icons/string/3x2/PE";
import EC from "country-flag-icons/string/3x2/EC";
import UY from "country-flag-icons/string/3x2/UY";
import PY from "country-flag-icons/string/3x2/PY";
import VE from "country-flag-icons/string/3x2/VE";
import CR from "country-flag-icons/string/3x2/CR";
import GT from "country-flag-icons/string/3x2/GT";
import DO from "country-flag-icons/string/3x2/DO";
import PA from "country-flag-icons/string/3x2/PA";
import BO from "country-flag-icons/string/3x2/BO";
import HN from "country-flag-icons/string/3x2/HN";
import NI from "country-flag-icons/string/3x2/NI";
import SV from "country-flag-icons/string/3x2/SV";
import CU from "country-flag-icons/string/3x2/CU";
import EU from "country-flag-icons/string/3x2/EU";

const FLAGS: Record<string, string> = { AT, BE, BG, CH, CY, CZ, DE, DK, EE, ES, FI, FR, GB, GR, HR, HU, IE, IS, IT, LI, LT, LU, LV, MC, MT, NL, NO, PL, PT, RO, SE, SI, SK, SM, TR, US, CA, BR, MX, AR, CL, CO, PE, EC, UY, PY, VE, CR, GT, DO, PA, BO, HN, NI, SV, CU, EU };

/** Country flag with its code as tooltip; falls back to the code where no flag is bundled. */
export function Flag({ code, title, dim = false }: { code: string; title?: string; dim?: boolean }) {
  const svg = FLAGS[code];
  const label = title ?? code;
  if (!svg) return <span title={label} className="text-[11px] font-semibold text-ink/60">{code}</span>;
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`inline-block h-[12px] w-[18px] shrink-0 overflow-hidden rounded-[2px] align-[-1px] shadow-[0_0_0_1px_rgba(0,0,0,0.1)] [&>svg]:block [&>svg]:h-full [&>svg]:w-full ${dim ? "opacity-45 grayscale" : ""}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
