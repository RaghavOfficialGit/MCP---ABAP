#!/usr/bin/env node

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from '@modelcontextprotocol/sdk/types.js';
import axios from 'axios';

const server = new Server(
  {
    name: 'mcp-abap-server',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// OAuth 2.0 Configuration
const OAUTH_CONFIG = {
  tokenUrl: 'https://mygo-bas-4e8bz4sk.authentication.us10.hana.ondemand.com/oauth/token',
  clientId: 'sb-btp-service!t212186',
  clientSecret: '84ff8372-70b1-4f6f-bc87-bf5e0b219a27$7vg5uQxkJxhBg4aR4RbQ050oEN-tq40lt0a4Cw1ighA=',
  apiUrl: 'https://mygo-consulting-inc-mygo-bas-4e8bz4sk-mygo-bas-btp-service-srv.cfapps.us10-001.hana.ondemand.com/odata/v4/catalog/ObjlistSet'
};

let accessToken = null;
let tokenExpiry = null;

// Get OAuth 2.0 access token
async function getAccessToken() {
  if (accessToken && tokenExpiry && Date.now() < tokenExpiry) {
    return accessToken;
  }

  try {
    const credentials = Buffer.from(
      `${OAUTH_CONFIG.clientId}:${OAUTH_CONFIG.clientSecret}`
    ).toString('base64');

    const response = await axios.post(
      OAUTH_CONFIG.tokenUrl,
      'grant_type=client_credentials',
      {
        headers: {
          'Authorization': `Basic ${credentials}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      }
    );

    accessToken = response.data.access_token;
    // Set expiry to 5 minutes before actual expiry to be safe
    tokenExpiry = Date.now() + (response.data.expires_in - 300) * 1000;
    
    return accessToken;
  } catch (error) {
    throw new McpError(
      ErrorCode.InternalError,
      `Failed to obtain access token: ${error.message}`
    );
  }
}

// Build OData filter query
function buildFilterQuery(params) {
  const filters = [];
  
  if (params.Package) {
    filters.push(`Package eq '${params.Package}'`);
  }
  
  if (params.Objtype) {
    filters.push(`Objtype eq '${params.Objtype}'`);
  }
  
  if (params.Objname) {
    filters.push(`Objname eq '${params.Objname}'`);
  }
  
  if (params.Objdesc) {
    filters.push(`contains(Objdesc,'${params.Objdesc}')`);
  }
  
  if (params.Transport) {
    filters.push(`Transport eq '${params.Transport}'`);
  }
  
  if (params.Createby) {
    filters.push(`Createby eq '${params.Createby}'`);
  }
  
  if (params.Lastupdated) {
    filters.push(`Lastupdated eq '${params.Lastupdated}'`);
  }
  
  return filters.length > 0 ? `$filter=${filters.join(' and ')}` : '';
}

// Query ABAP objects
async function queryAbapObjects(params) {
  try {
    const token = await getAccessToken();
    
    let url = OAUTH_CONFIG.apiUrl;
    const queryParams = [];
    
    // Add filter
    const filterQuery = buildFilterQuery(params);
    if (filterQuery) {
      queryParams.push(filterQuery);
    }
    
    // Add pagination
    if (params.$skip) {
      queryParams.push(`$skip=${params.$skip}`);
    }
    
    if (params.$top) {
      queryParams.push(`$top=${params.$top}`);
    }
    
    if (queryParams.length > 0) {
      url += '?' + queryParams.join('&');
    }
    
    const response = await axios.get(url, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });
    
    return response.data;
  } catch (error) {
    throw new McpError(
      ErrorCode.InternalError,
      `Failed to query ABAP objects: ${error.message}`
    );
  }
}

// List available tools
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: 'query_abap_objects',
        description: 'Query ABAP programs, classes, function modules, and other objects from SAP system',
        inputSchema: {
          type: 'object',
          properties: {
            Package: {
              type: 'string',
              description: 'Development package (e.g., "ZDEV")'
            },
            Objtype: {
              type: 'string',
              description: 'Object type (e.g., "CLAS" for classes, "PROG" for programs, "FUNC" for function modules)'
            },
            Objname: {
              type: 'string',
              description: 'Object name (program name, class name, function module name)'
            },
            Objdesc: {
              type: 'string',
              description: 'Object description (partial match)'
            },
            Transport: {
              type: 'string',
              description: 'Transport request number (e.g., "HMFK900264")'
            },
            Createby: {
              type: 'string',
              description: 'Created by username (e.g., "HALURI")'
            },
            Lastupdated: {
              type: 'string',
              description: 'Last updated date in YYYYMMDD format (e.g., "20260128")'
            },
            $skip: {
              type: 'number',
              description: 'Number of records to skip (for pagination)'
            },
            $top: {
              type: 'number',
              description: 'Maximum number of records to return (for pagination)'
            }
          }
        }
      },
      {
        name: 'get_object_types',
        description: 'Get list of available object types with descriptions',
        inputSchema: {
          type: 'object',
          properties: {}
        }
      }
    ]
  };
});

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case 'query_abap_objects':
        const result = await queryAbapObjects(args || {});
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2)
            }
          ]
        };

      case 'get_object_types':
        const objectTypes = {
          "CLAS": "Class",
          "PROG": "Program", 
          "FUNC": "Function Module",
          "TABL": "Table",
          "VIEW": "View",
          "DEVC": "Package",
          "FUGR": "Function Group",
          "INTF": "Interface",
          "DTEL": "Data Element",
          "DOMA": "Domain"
        };
        
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(objectTypes, null, 2)
            }
          ]
        };

      default:
        throw new McpError(
          ErrorCode.MethodNotFound,
          `Unknown tool: ${name}`
        );
    }
  } catch (error) {
    if (error instanceof McpError) {
      throw error;
    }
    
    throw new McpError(
      ErrorCode.InternalError,
      `Tool execution failed: ${error.message}`
    );
  }
});

// Start the server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('MCP ABAP Server running on stdio');
}

main().catch((error) => {
  console.error('Server error:', error);
  process.exit(1);
});
