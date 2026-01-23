/**
 * Invoice Ninja API v5 Client
 */

export class InvoiceNinjaError extends Error {
  constructor(
    message: string,
    public statusCode?: number,
    public response?: unknown
  ) {
    super(message);
    this.name = "InvoiceNinjaError";
  }
}

export class InvoiceNinjaClient {
  private baseUrl: string;
  private token: string;
  private companyId?: string;

  constructor(baseUrl: string, token: string, companyId?: string) {
    // Remove trailing slash and ensure no /api/v1 suffix
    this.baseUrl = baseUrl.replace(/\/+$/, "").replace(/\/api\/v1$/, "");
    this.token = token;
    this.companyId = companyId;
  }

  private async request<T>(
    method: string,
    endpoint: string,
    body?: unknown
  ): Promise<T> {
    const url = `${this.baseUrl}/api/v1${endpoint}`;

    const headers: Record<string, string> = {
      "X-API-TOKEN": this.token,
      "X-Requested-With": "XMLHttpRequest",
      "Content-Type": "application/json",
      Accept: "application/json",
    };

    if (this.companyId) {
      headers["X-API-Company-Id"] = this.companyId;
    }

    const response = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      let errorBody: unknown;
      try {
        errorBody = await response.json();
      } catch {
        errorBody = await response.text();
      }
      throw new InvoiceNinjaError(
        `API Error ${response.status}: ${JSON.stringify(errorBody)}`,
        response.status,
        errorBody
      );
    }

    return response.json();
  }

  async get<T>(endpoint: string): Promise<T> {
    return this.request<T>("GET", endpoint);
  }

  async post<T>(endpoint: string, body: unknown): Promise<T> {
    return this.request<T>("POST", endpoint, body);
  }

  async put<T>(endpoint: string, body: unknown): Promise<T> {
    return this.request<T>("PUT", endpoint, body);
  }

  async delete<T>(endpoint: string): Promise<T> {
    return this.request<T>("DELETE", endpoint);
  }

  // Test connection by getting company info
  async testConnection(): Promise<{ success: boolean; company?: string; user?: string; error?: string }> {
    try {
      const data = await this.get<{ company_name: string; user_name: string }>("/ping");
      return { success: true, company: data.company_name, user: data.user_name };
    } catch (error) {
      if (error instanceof InvoiceNinjaError) {
        return { success: false, error: error.message };
      }
      return { success: false, error: String(error) };
    }
  }
}
