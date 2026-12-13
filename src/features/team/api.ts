import { api } from '@/services/api';
import type { TeamMe, TeamMember, TeamPayload } from '@/types/api';

export interface TeamMemberCreate {
  name: string;
  /** 10 digits or +91XXXXXXXXXX: the number they'll log in with. */
  phone: string;
  role: TeamMember['role'];
}

export type TeamMemberUpdate = { id: number } & Partial<Pick<TeamMember, 'name' | 'role' | 'is_active'>>;

export const teamApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** Who is logged in here and what the portal should show them. */
    getTeamMe: build.query<TeamMe, void>({
      query: () => '/vendor/dashboard/api/me/',
      providesTags: ['Me'],
    }),
    getTeam: build.query<TeamPayload, void>({
      query: () => '/vendor/dashboard/api/team/',
      providesTags: ['Team'],
    }),
    addTeamMember: build.mutation<TeamMember, TeamMemberCreate>({
      query: (data) => ({ url: '/vendor/dashboard/api/team/', method: 'POST', data }),
      invalidatesTags: ['Team'],
    }),
    updateTeamMember: build.mutation<TeamMember, TeamMemberUpdate>({
      query: ({ id, ...data }) => ({ url: `/vendor/dashboard/api/team/${id}/`, method: 'PATCH', data }),
      invalidatesTags: ['Team'],
    }),
    removeTeamMember: build.mutation<void, number>({
      query: (id) => ({ url: `/vendor/dashboard/api/team/${id}/`, method: 'DELETE' }),
      invalidatesTags: ['Team'],
    }),
  }),
});

export const { useGetTeamMeQuery, useGetTeamQuery, useAddTeamMemberMutation, useUpdateTeamMemberMutation, useRemoveTeamMemberMutation } = teamApi;
