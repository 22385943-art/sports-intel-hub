/** Texto en minúsculas y sin tildes: «doncic» encuentra a «Dončić». */
export const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
export const matches = (name: string, query: string) => plain(name).includes(plain(query));
