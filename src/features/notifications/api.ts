import { api } from '@/services/api';
import type { NotificationSettings, NotificationSettingsUpdate, ServerNotificationList, ServerNotification } from '@/types/api';

/** The server's notification centre (GET /vendor/dashboard/api/notifications/). */
export const notificationsApi = api.injectEndpoints({
  endpoints: (build) => ({
    listServerNotifications: build.query<ServerNotificationList, { page?: number; unread?: boolean }>({
      query: ({ page = 1, unread }) => ({ url: '/vendor/dashboard/api/notifications/', params: { page, unread: unread ? 1 : undefined } }),
      providesTags: ['Notifications'],
    }),
    markNotificationRead: build.mutation<ServerNotification, number>({
      query: (id) => ({ url: `/vendor/dashboard/api/notifications/${id}/read/`, method: 'POST' }),
      invalidatesTags: ['Notifications'],
    }),
    markAllNotificationsRead: build.mutation<{ marked_read: number }, void>({
      query: () => ({ url: '/vendor/dashboard/api/notifications/read-all/', method: 'POST' }),
      invalidatesTags: ['Notifications'],
    }),
    notificationSettings: build.query<NotificationSettings, void>({
      query: () => '/vendor/dashboard/api/notifications/settings/',
      providesTags: ['NotificationSettings'],
    }),
    updateNotificationSettings: build.mutation<NotificationSettings, NotificationSettingsUpdate>({
      query: (data) => ({ url: '/vendor/dashboard/api/notifications/settings/', method: 'PATCH', data }),
      // The server answers with the saved settings.
      async onQueryStarted(_change, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(notificationsApi.util.upsertQueryData('notificationSettings', undefined, data));
        } catch {
          // the caller shows the error; the settings on screen stay as they were
        }
      },
    }),
  }),
});

export const {
  useListServerNotificationsQuery,
  useMarkNotificationReadMutation,
  useMarkAllNotificationsReadMutation,
  useNotificationSettingsQuery,
  useUpdateNotificationSettingsMutation,
} = notificationsApi;
