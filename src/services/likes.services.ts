import LikeTweet from '~/models/schemas/Like.schema'
import databaseService from './database.services'
import { ObjectId } from 'mongodb'
import { NotificationType, TweetAudience } from '~/constants/enums'
import notificationsService from './notifications.services'
import Notification from '~/models/schemas/Notification.schema'

class LikesService {
  async LikeTweet(tweet_id: string, user_id: string) {
    // 1. CHECK XEM ĐÃ LIKE CHƯA (Để tránh spam thông báo & lỗi DB)
    const existingLike = await databaseService.like.findOne({
      user_id: new ObjectId(user_id),
      tweet_id: new ObjectId(tweet_id)
    })
    if (existingLike) {
      return existingLike
    }

    const newLike = await databaseService.like.insertOne(
      new LikeTweet({
        user_id: new ObjectId(user_id),
        tweet_id: new ObjectId(tweet_id)
      })
    )
    const tweet = await databaseService.tweets.findOne({ _id: new ObjectId(tweet_id) })

    // nếu tweet tồn tại và người like không phải là chủ sở hữu tweet thì mới tạo thông báo
    if (tweet && tweet.user_id.toString() !== user_id) {
      await databaseService.notification.insertOne(
        new Notification({
          sender_id: new ObjectId(user_id),
          receiver_id: new ObjectId(tweet.user_id),
          type: NotificationType.LIKE,
          tweet_id: new ObjectId(tweet_id)
        })
      )
    }
    return newLike
  }

  async unLikeTweet(tweet_id: string, user_id: string) {
    const result = await databaseService.like.findOneAndDelete({
      user_id: new ObjectId(user_id),
      tweet_id: new ObjectId(tweet_id)
    })
    return result
  }

  async ListLikedTweets({ user_id, limit, page }: { user_id: string; limit: number; page: number }) {
    const [result, total] = await Promise.all([
      databaseService.like
        .aggregate([
          {
            $match: {
              user_id: new ObjectId(user_id)
            }
          },
          { $sort: { created_at: -1 } },
          { $skip: limit * (page - 1) },
          { $limit: limit },

          // 1. Lấy thông tin Tweet gốc
          {
            $lookup: {
              from: 'tweets',
              localField: 'tweet_id',
              foreignField: '_id',
              as: 'tweets'
            }
          },
          { $unwind: '$tweets' },
          {
            $match: {
              'tweets.audience': { $in: [TweetAudience.Everyone, TweetAudience.TwitterCircle] } // Lọc bài công khai
            }
          },

          // 2. Lấy thông tin Tác giả (Author)
          {
            $lookup: {
              from: 'users',
              localField: 'tweets.user_id',
              foreignField: '_id',
              as: 'author'
            }
          },
          { $unwind: '$author' },

          // 3. Lấy số lượt LIKE
          {
            $lookup: {
              from: 'likes', // Tên collection lưu likes
              localField: 'tweets._id',
              foreignField: 'tweet_id',
              as: 'tweet_likes'
            }
          },

          // 4. Lấy số lượt BOOKMARK
          {
            $lookup: {
              from: 'bookmarks', // Tên collection lưu bookmarks
              localField: 'tweets._id',
              foreignField: 'tweet_id',
              as: 'tweet_bookmarks'
            }
          },

          // 5. Lấy số lượt COMMENT (nếu cần)
          {
            $lookup: {
              from: 'tweets',
              localField: 'tweets._id',
              foreignField: 'parent_id',
              as: 'tweet_comments'
            }
          },

          // 6. Format lại dữ liệu trả về (Project)
          {
            $project: {
              _id: 0,
              liked_at: '$created_at', // Thời gian like/bookmark

              // Thông tin tweet
              tweets: {
                _id: '$tweets._id',
                user_id: '$tweets.user_id',
                type: '$tweets.type',
                content: '$tweets.content',
                medias: '$tweets.medias',
                audience: '$tweets.audience',
                hashtags: '$tweets.hashtags',
                mentions: '$tweets.mentions',
                created_at: '$tweets.created_at',
                updated_at: '$tweets.updated_at',
                user_views: '$tweets.user_views', //
                guest_views: '$tweets.guest_views',

                // Đếm số lượng bằng $size
                like_count: { $size: '$tweet_likes' },
                bookmark_count: { $size: '$tweet_bookmarks' },
                comment_count: {
                  $size: {
                    $filter: {
                      input: '$tweet_comments',
                      as: 'comment',
                      cond: { $eq: ['$$comment.type', 2] } // Giả sử type 2 là comment
                    }
                  }
                }
              },

              // Thông tin tác giả
              author: {
                _id: '$author._id',
                name: '$author.name',
                username: '$author.username',
                avatar: '$author.avatar'
              }
            }
          }
        ])
        .toArray(),
      databaseService.like.countDocuments({
        user_id: new ObjectId(user_id)
      })
    ])
    return { result, total }
  }
}

const likesService = new LikesService()

export default likesService
