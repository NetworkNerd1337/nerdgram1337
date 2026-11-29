/** A links table with the diagram column filled in. The same name is one child diagram. */
export const SPLIT_SAMPLE_CSV = `localDevice,localPort,remoteDevice,remotePort,diagram
core-rtr,Gi0/0,dist-a,Gi0/1,Core
core-rtr,Gi0/1,dist-b,Gi0/1,Core
dist-a,Gi0/1,core-rtr,Gi0/0,Access
dist-a,Gi0/2,access-sw,Gi0/1,Access
dist-b,Gi0/1,core-rtr,Gi0/1,Access
dist-b,Gi0/2,access-sw2,Gi0/1,Access
access-sw,Gi0/1,dist-a,Gi0/2,Access
access-sw2,Gi0/1,dist-b,Gi0/2,Access
`;

export const SPLIT_SAMPLE_NAME = "campus-split.csv";
