// Bangla dictionary, one file per area, merged here. Keys are the exact English text used in t().
import common from "./common";
import shell from "./shell";
import booking from "./booking";
import patient from "./patient";

export default { ...common, ...shell, ...booking, ...patient };
