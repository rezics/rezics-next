import { readCursors, type ManagementSearch } from './data';

const managementWindow = {
  validateSearch: readCursors,
  loaderDeps: ({ search }: { search: ManagementSearch }) => search,
  gcTime: 0,
};

// Directory return coordinates survive detail pagination without becoming active feeds.
export const directoryRouteOptions = {
  ...managementWindow,
  staticData: { publicCache: false, readingWindowSearch: /^(organizationsCursor|operatorsCursor)$/ },
};

export const detailRouteOptions = {
  ...managementWindow,
  staticData: { publicCache: false, readingWindowSearch: /^(membersCursor|operatorsCursor)$/ },
};
