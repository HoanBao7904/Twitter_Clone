import { ObjectId } from 'mongodb'
import databaseService from './database.services'
import BookMark from '~/models/schemas/BookMark.schema'
import { NotificationType, TweetAudience, TweetType } from '~/constants/enums'
import Notification from '~/models/schemas/Notification.schema'

class BookMarksService {
  async bookMarkTweet(tweet_id: string, user_id: string) {
    // 1. CHECK XEM ĐÃ BOOKMARK CHƯA (Để tránh spam thông báo & lỗi DB)
    const existingBookmark = await databaseService.bookmark.findOne({
      user_id: new ObjectId(user_id),
      tweet_id: new ObjectId(tweet_id)
    })
    if (existingBookmark) {
      return existingBookmark
    }

    const newBookmark = await databaseService.bookmark.insertOne(
      new BookMark({
        user_id: new ObjectId(user_id),
        tweet_id: new ObjectId(tweet_id)
      })
    )
    const tweet = await databaseService.tweets.findOne({ _id: new ObjectId(tweet_id) })

    // nếu tweet tồn tại và người bookmark không phải là chủ sở hữu tweet thì mới tạo thông báo
    if (tweet && tweet.user_id.toString() !== user_id) {
      await databaseService.notification.insertOne(
        new Notification({
          sender_id: new ObjectId(user_id),
          receiver_id: new ObjectId(tweet.user_id),
          type: NotificationType.BOOKMARK,
          tweet_id: new ObjectId(tweet_id)
        })
      )
    }
    return newBookmark
  }

  async unbookMarkTweet(tweet_id: string, user_id: string) {
    //kiểm tra nếu có thì xóa
    const result = await databaseService.bookmark.findOneAndDelete({
      user_id: new ObjectId(user_id),
      tweet_id: new ObjectId(tweet_id)
    })
    return result
  }

  async unbookMarkTweetByBorkMarkId(borkmark_id: string) {
    //kiểm tra nếu có thì xóa
    const result = await databaseService.bookmark.findOneAndDelete({
      _id: new ObjectId(borkmark_id)
    })
    return result
  }

  // async ListBookMarkTweets({ user_id, limit, page }: { user_id: string; limit: number; page: number }) {
  //   const [result, total] = await Promise.all([
  //     databaseService.bookmark
  //       .aggregate([
  //         {
  //           $match: {
  //             user_id: new ObjectId(user_id)
  //           }
  //         },
  //         { $sort: { created_at: -1 } },
  //         { $skip: limit * (page - 1) },
  //         { $limit: limit },

  //         // 1. Lấy thông tin Tweet gốc
  //         {
  //           $lookup: {
  //             from: 'tweets',
  //             localField: 'tweet_id',
  //             foreignField: '_id',
  //             as: 'tweets'
  //           }
  //         },
  //         { $unwind: '$tweets' },
  //         {
  //           $match: {
  //             'tweets.audience': { $in: [TweetAudience.Everyone, TweetAudience.TwitterCircle] } // Lọc bài công khai
  //           }
  //         },

  //         // 2. Lấy thông tin Tác giả (Author)
  //         {
  //           $lookup: {
  //             from: 'users',
  //             localField: 'tweets.user_id',
  //             foreignField: '_id',
  //             as: 'author'
  //           }
  //         },
  //         { $unwind: '$author' },

  //         // 3. Lấy số lượt LIKE
  //         {
  //           $lookup: {
  //             from: 'likes', // Tên collection lưu likes
  //             localField: 'tweets._id',
  //             foreignField: 'tweet_id',
  //             as: 'tweet_likes'
  //           }
  //         },

  //         // 4. Lấy số lượt BOOKMARK
  //         {
  //           $lookup: {
  //             from: 'bookmarks', // Tên collection lưu bookmarks
  //             localField: 'tweets._id',
  //             foreignField: 'tweet_id',
  //             as: 'tweet_bookmarks'
  //           }
  //         },

  //         // 5. Lấy số lượt COMMENT (nếu cần)
  //         {
  //           $lookup: {
  //             from: 'tweets',
  //             localField: 'tweets._id',
  //             foreignField: 'parent_id',
  //             as: 'tweet_comments'
  //           }
  //         },

  //         // 6. Format lại dữ liệu trả về (Project)
  //         {
  //           $project: {
  //             _id: 0,
  //             liked_at: '$created_at', // Thời gian like/bookmark

  //             // Thông tin tweet
  //             tweets: {
  //               _id: '$tweets._id',
  //               user_id: '$tweets.user_id',
  //               type: '$tweets.type',
  //               content: '$tweets.content',
  //               medias: '$tweets.medias',
  //               audience: '$tweets.audience',
  //               hashtags: '$tweets.hashtags',
  //               mentions: '$tweets.mentions',
  //               created_at: '$tweets.created_at',
  //               updated_at: '$tweets.updated_at',
  //               user_views: '$tweets.user_views', //
  //               guest_views: '$tweets.guest_views',

  //               // Đếm số lượng bằng $size
  //               like_count: { $size: '$tweet_likes' },
  //               bookmark_count: { $size: '$tweet_bookmarks' },
  //               comment_count: {
  //                 $size: {
  //                   $filter: {
  //                     input: '$tweet_comments',
  //                     as: 'comment',
  //                     cond: { $eq: ['$$comment.type', 2] } // Giả sử type 2 là comment
  //                   }
  //                 }
  //               }
  //             },

  //             // Thông tin tác giả
  //             author: {
  //               _id: '$author._id',
  //               name: '$author.name',
  //               username: '$author.username',
  //               avatar: '$author.avatar'
  //             }
  //           }
  //         }
  //       ])
  //       .toArray(),
  //     // đếm tổng số lượng tweet đã bookmark
  //     databaseService.bookmark.countDocuments({ user_id: new ObjectId(user_id) })
  //   ])
  //   return { result, total }
  // }

  async ListBookMarkTweets({ user_id, limit, page }: { user_id: string; limit: number; page: number }) {
    const [result, total] = await Promise.all([
      databaseService.bookmark
        .aggregate([
          {
            $match: {
              user_id: new ObjectId(user_id)
            }
          },
          { $sort: { created_at: -1 } },
          { $skip: limit * (page - 1) },
          { $limit: limit },

          // 1. Lấy thông tin Tweet gốc (giữ nguyên logic gốc)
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
              'tweets.audience': { $in: [TweetAudience.Everyone, TweetAudience.TwitterCircle] }
            }
          },

          // 2. Đưa tweets lên root cho phẳng giống getnewFeeds
          {
            $replaceRoot: {
              newRoot: {
                $mergeObjects: ['$tweets', { liked_at: '$created_at' }]
              }
            }
          },

          // 3. Lấy thông tin Tác giả (đổi tên thành user giống getnewFeeds)
          {
            $lookup: {
              from: 'users',
              localField: 'user_id',
              foreignField: '_id',
              as: 'user'
            }
          },
          { $unwind: '$user' },

          // 4. Lookup hashtags & mentions thành object giống getnewFeeds
          {
            $lookup: {
              from: 'hashtags',
              localField: 'hashtags',
              foreignField: '_id',
              as: 'hashtags'
            }
          },
          {
            $lookup: {
              from: 'users',
              localField: 'mentions',
              foreignField: '_id',
              as: 'mentions'
            }
          },
          {
            $addFields: {
              mentions: {
                $map: {
                  input: '$mentions',
                  as: 'mention',
                  in: {
                    _id: '$$mention._id',
                    name: '$$mention.name',
                    username: '$$mention.username',
                    email: '$$mention.email'
                  }
                }
              }
            }
          },

          // 5. Đếm likes, bookmarks, retweetCount, CommentCount, QuoteCount giống getnewFeeds
          {
            $lookup: {
              from: 'bookmarks',
              localField: '_id',
              foreignField: 'tweet_id',
              as: 'bookmarks'
            }
          },
          {
            $lookup: {
              from: 'likes',
              localField: '_id',
              foreignField: 'tweet_id',
              as: 'likes'
            }
          },
          {
            $lookup: {
              from: 'tweets',
              localField: '_id',
              foreignField: 'parent_id',
              as: 'tweet_children'
            }
          },
          {
            $addFields: {
              bookmarks: { $size: '$bookmarks' },
              likes: { $size: '$likes' },
              retweetCount: {
                $size: {
                  $filter: {
                    input: '$tweet_children',
                    as: 'children',
                    cond: { $eq: ['$$children.type', TweetType.Retweet] }
                  }
                }
              },
              CommentCount: {
                $size: {
                  $filter: {
                    input: '$tweet_children',
                    as: 'children',
                    cond: { $eq: ['$$children.type', TweetType.Comment] }
                  }
                }
              },
              QuoteCount: {
                $size: {
                  $filter: {
                    input: '$tweet_children',
                    as: 'children',
                    cond: { $eq: ['$$children.type', TweetType.QuoteTweet] }
                  }
                }
              }
            }
          },

          // 6. Ẩn field nhạy cảm giống getnewFeeds
          {
            $project: {
              tweet_children: 0,
              'user.password': 0,
              'user.email': 0,
              'user.email_verify_token': 0,
              'user.forgot_password_token': 0,
              'user.date_of_birth': 0,
              'user.twitter_circle': 0
            }
          }
        ])
        .toArray(),

      databaseService.bookmark.countDocuments({ user_id: new ObjectId(user_id) })
    ])

    return { result, total }
  }
}

const bookMarksService = new BookMarksService()
export default bookMarksService
