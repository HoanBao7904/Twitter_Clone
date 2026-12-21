import { TweetAudience, TweetType } from '~/constants/enums'
import { Media } from '../Orther'
import { ParamsDictionary, Query } from 'express-serve-static-core'
import { ObjectId } from 'mongodb'

export interface TweetRequestBody {
  type: TweetType
  audience: TweetAudience
  content: string
  parent_id: null | string //  chỉ null khi tweet gốc, không thì là tweet_id cha dạng string
  hashtags: string[] // tên của hashtag dạng ['javascript', 'reactjs']
  mentions: string[] // user_id[]
  medias: Media[]
}

export interface TweetParam extends ParamsDictionary {
  tweet_id: string
}

export interface TweetQuery extends Query, PaginationQuery {
  tweet_type: string
}

export interface PaginationQuery extends Query {
  page: string
  limit: string
}

export interface bodyRetweet {
  type: TweetType
  content?: string
  parent_id: string
  hashtags?: string[]
  mentions?: string[]
  medias?: Media[]
}
