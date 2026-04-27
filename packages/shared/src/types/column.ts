export interface Column {
  name: string;
  label?: string;
  data_type: "date" | "number" | "string";
  role: "dimension" | "measure";
  filterable: boolean;
  cardinality?: "low" | "high";
}
